import { z } from 'zod'

// 管理端：创意、受理、准专家、测试、专家（后端 app/interfaces/endpoints/knowbot_routes.py 与
// knowbot_views.py，SDD 0037）。代码里仍叫 request（创意的名称）、draft（准专家）。
// 回包里多出来的字段不算错（账 144：线上前端按严格形状校验，后端多一个字段整页就读不出），
// 少了、类型不对才算。

const RUNTIME = /^[a-z][a-z0-9-]{0,31}$/
const CASE_ID = /^[A-Za-z0-9._-]{1,64}$/
const when = z.string().nullable()

export const DRAFT_STATUSES = ['pending_test', 'testing', 'passed', 'failed'] as const
export const TEST_STATUSES = [
  'queued',
  'running',
  'waiting',
  'passed',
  'failed',
  'platform_error',
] as const
export const EXPERT_STAGES = [
  'to_return',
  'awaiting_user',
  'declined',
  'to_review',
  'rejected',
  'to_deliver',
  'listed',
  'stopped',
] as const
export const CHECKS = ['C-L5', 'C-L2', 'C-L1'] as const

const sixAnswersSchema = z.object({
  solves: z.string(),
  not_solves: z.string(),
  inputs: z.string(),
  steps: z.string(),
  outputs: z.string(),
  correctness: z.string(),
})

export const ideaSchema = z.union([
  z.object({ kind: z.literal('six_questions'), answers: sixAnswersSchema }),
  z.object({ kind: z.literal('skill'), skill: z.string() }),
  z.object({ kind: z.literal('question'), question: z.string() }),
])

const acceptanceSchema = z.object({
  accepted: z.boolean(),
  reason: z.string().nullable(),
  decided_at: when,
  trial: z.boolean(),
  checks: z.record(z.string(), z.object({ ok: z.boolean(), note: z.string() })),
  decided_by: z.string(),
  // formal：正式受理；self：作者选了自己来（运营看不到这种，留着类型以防万一）
  kind: z.enum(['formal', 'self']).default('formal'),
})

// 作者给平台的一张授权（SDD 0046 第四节）：孵化（请平台孵化）或测试（交平台测这一次）
export const grantSchema = z.object({
  grant_id: z.string().uuid(),
  kind: z.enum(['incubate', 'test']),
  draft_id: z.string().uuid().nullable(),
  state: z.enum(['pending', 'active', 'declined', 'revoked', 'ended', 'expired']),
  budget_limit: z.string(),
  granted_at: when,
  expires_at: when,
  decided_at: when,
  reason: z.string().nullable(),
  ended_at: when,
  basis: z.string(),
  decided_by: z.string().nullable(),
  ended_by: z.string().nullable(),
})
export type Grant = z.infer<typeof grantSchema>
export const grantResultSchema = z.object({ contract_version: z.literal(1), grant: grantSchema })

const versionSchema = z.object({
  version: z.number().int().min(1),
  idea: ideaSchema,
  cases: z.array(z.record(z.string(), z.unknown())),
  consent_version: z.number().int().min(0),
  created_at: when,
  acceptance: acceptanceSchema.nullable(),
  created_by: z.string(),
})

// 规则出处的形状归 knowmart 清单外层；这里只取要给人核对的三项
const ruleSourceSchema = z.object({ rule: z.string(), source: z.string(), ref: z.string() })

const userReviewSchema = z
  .object({
    state: z.enum(['pending', 'ok', 'not_ok']),
    note: z.string().nullable().optional(),
    requested_at: when,
    answered_at: when.optional(),
  })
  .nullable()

const draftSchema = z.object({
  draft_id: z.string().uuid(),
  label: z.string(),
  version: z.string().regex(/^[1-9][0-9]{0,5}$/),
  revision: z.number().int().min(1),
  request_version: z.number().int().min(1),
  status: z.enum(DRAFT_STATUSES),
  // 作者自己出的（self）还是平台出的（platform）
  mode: z.enum(['self', 'platform']).default('platform'),
  name: z.string().nullable(),
  created_at: when,
  user_review: userReviewSchema,
  manifest_sha256: z.string().optional(),
  rule_sources: z.array(ruleSourceSchema),
  rules_reviewed_by: z.string().nullable(),
  rules_reviewed_at: when,
  requested_by: z.string().nullable().optional(),
  // 待测的还差什么：版本号已出过专家（再孵化）、出处没核、这个名称有测试在跑
  blocked: z.enum(['version_taken', 'rules_not_reviewed', 'test_running']).nullable(),
})

const caseResultSchema = z.object({
  case_id: z.string().regex(CASE_ID),
  status: z.enum(['passed', 'failed', 'needs_human', 'error']),
  steps: z
    .array(
      z.object({
        step_id: z.string().min(1).max(128),
        accepted: z.boolean(),
        failed_checks: z.array(z.string()).max(64),
        // 没过的为什么没过，一条一句（审读第 3 条）；之前的报告没有
        details: z.array(z.string().max(200)).max(64).optional(),
      }),
    )
    .max(200),
  expectations: z.array(z.boolean()).max(64),
  note: z.string().max(1000).nullable(),
})

const reportSchema = z.object({
  status: z.string().min(1).max(32),
  cases: z.array(caseResultSchema).max(50),
  cost: z.object({ spent: z.string().max(32), currency: z.literal('CNY') }).nullable(),
  finished_at: when,
})

// 在跑的那条用例走到哪了（待办账 135）；只有编号、计数、步名和钱
const progressSchema = z.object({
  case_id: z.string().regex(CASE_ID),
  cases_done: z.number().int().min(0),
  cases_total: z.number().int().min(1),
  step: z.number().int().min(0),
  steps_total: z.number().int().min(0),
  step_title: z.string().max(200).optional(),
  attempt: z.number().int().min(0).optional(),
  spent: z.string().max(32),
  queued_behind: z.string().max(64).nullable().optional(),
})

const testSchema = z.object({
  test_id: z.string().uuid(),
  number: z.number().int().min(1),
  draft_id: z.string().uuid(),
  label: z.string().nullable(),
  status: z.enum(TEST_STATUSES),
  started_at: when,
  finished_at: when,
  report: reportSchema.nullable(),
  // 0012 之前测的（从准专家上搬来的那一次）：再之前的没留记录
  backfilled: z.boolean(),
  run_id: z.string().nullable(),
  budget_limit: z.string().nullable(),
  timeout_seconds: z.number().int().nullable(),
  started_by: z.string().nullable(),
  error: z.string().nullable(),
  progress: progressSchema.nullable(),
  run_status: z.string().nullable(),
  run_running_since: when,
  // 已受理还没开跑时在等什么（账 141）
  run_blocked: z.enum(['computer_offline', 'folder_not_ready']).nullable(),
  // 自助、平台，或公开交付时平台发起的重跑（SDD 0046 第三、五节）
  mode: z.enum(['platform', 'self', 'rerun']).default('platform'),
})

// 交付（SDD 0046 第五节）：作者「提交交付」的一次，审核员看到的样子
export const DELIVERY_STATUSES = ['reviewing', 'approved', 'rejected', 'withdrawn'] as const
const findingSchema = z.object({
  kind: z.enum([
    'manual_unretested',
    'test_not_passed',
    'not_accepted',
    'cases_mismatch',
    'outputs_missing',
    'flagged_word',
  ]),
  case_id: z.string().optional(),
  rule: z.string().optional(),
  word: z.string().optional(),
})
const deliverySchema = z.object({
  delivery_id: z.string().uuid(),
  listing: z.enum(['self', 'public']),
  conversion: z.boolean(),
  test_mode: z.enum(['self', 'platform', 'unrun']),
  needs_rerun: z.boolean(),
  budget_limit: z.string().nullable(),
  status: z.enum(DELIVERY_STATUSES),
  submitted_at: when,
  submitted_by: z.string(),
  auto_check: z
    .object({ passed: z.boolean(), findings: z.array(findingSchema), checked_at: z.string() })
    .nullable(),
  binding_problem: z.string().nullable(),
  bindings: z.array(
    z.object({
      material_id: z.string(),
      version_no: z.number().int(),
      license: z.string().nullable().optional(),
    }),
  ),
  binding_check: z
    .object({
      problem: z.string().nullable(),
      items: z.array(
        z.object({
          material_id: z.string(),
          version_no: z.number().int(),
          state: z.string().nullable(),
          license: z.string().nullable(),
          shareable: z.boolean(),
        }),
      ),
      checked_at: z.string(),
    })
    .nullable(),
  rerun: z
    .object({
      test_id: z.string().uuid(),
      number: z.number().int(),
      status: z.enum(TEST_STATUSES),
      report: reportSchema.nullable(),
    })
    .nullable(),
  decided_at: when,
  decided_by: z.string().nullable(),
  reason: z.string().nullable(),
  category: z.string().nullable(),
  delivered_at: when,
  delivery_error: z.string().nullable(),
  listing_status: z.string().nullable(),
  withdrawn_at: when.optional(),
  withdrawn_by: z.string().nullable().optional(),
  withdraw_reason: z.string().nullable().optional(),
  basis: z.string(),
  consent_ended_at: when,
})

const expertSchema = z.object({
  expert_id: z.string().uuid(),
  manual_release: z
    .object({
      release_id: z.string().uuid(),
      retested: z.literal(false),
      manifest_sha256: z.string(),
    })
    .nullable()
    .optional(),
  version: z.number().int().min(1),
  name: z.string().nullable(),
  stage: z.enum(EXPERT_STAGES),
  draft_id: z.string().uuid(),
  label: z.string().nullable(),
  test_id: z.string().uuid().nullable(),
  test_number: z.number().int().nullable(),
  created_at: when,
  returned_at: when,
  user_accepted: z.boolean().nullable(),
  user_decided_at: when,
  review_approved: z.boolean().nullable(),
  review_listing: z.enum(['self', 'public']).nullable(),
  review_reason: z.string().nullable(),
  reviewed_at: when,
  listed_at: when,
  knowbot_id: z.string().nullable(),
  listing_status: z.string().nullable(),
  stopped_at: when,
  stop_reason: z.string().nullable(),
  // 试行期上架：两道门之前交付
  trial: z.boolean(),
  returned_by: z.string().nullable(),
  user_decided_by: z.string().nullable(),
  reviewed_by: z.string().nullable(),
  stopped_by: z.string().nullable(),
  digest: z.string().nullable(),
  delivery_error: z.string().nullable(),
  // 平台孵化、平台测的要平台先交回；测试通过的那一次的模式；交付过程（新的在前）
  needs_return: z.boolean().default(true),
  test_mode: z.enum(['platform', 'self', 'rerun']).nullable().default(null),
  deliveries: z.array(deliverySchema).default([]),
  // knowmart 那头这一版现在怎样：待处理（所绑数据失效）与原因（0043 第 4.3 节）
  market_status: z.string().nullable().optional(),
  held_reason: z.string().nullable().optional(),
})

export const categoriesSchema = z.object({
  contract_version: z.literal(1),
  categories: z.array(z.string()),
})
export const deliveryResultSchema = deliverySchema.extend({ contract_version: z.literal(1) })
export const rerunStartedSchema = z.object({
  contract_version: z.literal(1),
  test_id: z.string().uuid(),
  status: z.enum(TEST_STATUSES),
})

const summarySchema = z.object({
  version: z.number().int().min(1),
  acceptance: z.enum(['accepted', 'rejected']).nullable(),
  draft: z.string().nullable(),
  test: z.object({ number: z.number().int(), status: z.enum(TEST_STATUSES) }).nullable(),
  expert: z.object({ version: z.number().int(), stage: z.enum(EXPERT_STAGES) }).nullable(),
})

const brief = {
  item_id: z.string().uuid().optional(),
  request_id: z.string().uuid(),
  title: z.string().min(1).max(80),
  owner_subject: z.string().min(1).max(512),
}

// 补充方法（SDD 0035，已取消）：旧的只读

const answeredSchema = z.object({
  question_id: z.string().uuid(),
  kind: z.enum(['tool_approval', 'question', 'ask_before', 'data']),
  case_id: z.string(),
  key: z.string().nullable(),
  text: z.string(),
  answer: z
    .object({
      text: z.string().optional(),
      option_id: z.string().optional(),
      decision: z.string().optional(),
      data: z
        .object({ items: z.array(z.object({ name: z.string().optional() })).default([]) })
        .optional(),
    })
    .nullable(),
  answered_by: z.enum(['operator', 'user']).nullable(),
  answered_at: when,
  draft_id: z.string().uuid(),
  route_reason: z.string().nullable(),
})

// 详情页的记录：哪个过程、输入、输出、谁、何时（各过程带的项不同）
const eventSchema = z
  .object({ at: z.string(), kind: z.string(), by: z.string().nullable().optional() })
  .catchall(z.unknown())

export const detailSchema = z.object({
  contract_version: z.literal(1),
  ...brief,
  // 现在的孵化是自己来还是平台；作者给平台的授权
  incubation_mode: z.enum(['self', 'platform']),
  grants: z.array(grantSchema),
  runtime: z.string().regex(RUNTIME),
  created_at: when,
  latest_version: z.number().int().min(1),
  summary: summarySchema,
  consent_version: z.number().int().min(0),
  consent_current: z.number().int().min(1),
  versions: z.array(versionSchema),
  drafts: z.array(draftSchema),
  tests: z.array(testSchema),
  experts: z.array(expertSchema),
  timeline: z.array(eventSchema),
  answered: z.array(answeredSchema),
})

export const countsSchema = z.object({
  contract_version: z.literal(1),
  counts: z
    .object({
      acceptance: z.number().int().min(0),
      incubation: z.number().int().min(0),
      tests: z.number().int().min(0),
      delivery: z.number().int().min(0),
    })
    .partial(),
})

// 受理栏两种（SDD 0046 第四节）：正式受理（作者请了平台孵化的创意版本）、轻受理（作者交平台测的
// 那一位准专家，只看它，不看创意）
const formalItem = z.object({
  ...brief,
  assignment: z.string().uuid(),
  acceptance_kind: z.literal('formal'),
  category: z.enum(['pending', 'accepted', 'rejected']),
  ...versionSchema.shape,
})
const lightItem = z.object({
  ...brief,
  assignment: z.string().uuid(),
  acceptance_kind: z.literal('light'),
  category: z.enum(['light_pending', 'light_accepted', 'light_declined']),
  draft: draftSchema,
  grant: grantSchema,
})
const acceptanceItem = z.discriminatedUnion('acceptance_kind', [formalItem, lightItem])

const incubationItem = z.object({
  ...brief,
  category: z.enum(['todo', 'in_progress', 'done']),
  latest_version: z.number().int().min(1),
  latest_accepted: z.number().int().min(1).nullable(),
  draft: draftSchema.nullable(),
})

const testItem = z.object({
  ...brief,
  category: z.enum(['to_start', 'queued', 'running', 'waiting', 'finished']),
  draft: draftSchema.nullable(),
  test: testSchema.nullable(),
})

const deliveryItem = z.object({
  ...brief,
  category: z.enum(['to_return', 'awaiting_user', 'to_review', 'listed', 'not_listed', 'stopped']),
  ...expertSchema.shape,
})

const boardOf = <T extends z.ZodTypeAny>(column: string, item: T) =>
  z.object({ contract_version: z.literal(1), column: z.literal(column), items: z.array(item) })

export const acceptanceBoardSchema = boardOf('acceptance', acceptanceItem)
export const incubationBoardSchema = boardOf('incubation', incubationItem)
export const testsBoardSchema = boardOf('tests', testItem)
export const deliveryBoardSchema = boardOf('delivery', deliveryItem)

// 测试中待人决定的问题（有人值守）：审批由我们答；判断与开步前的提问建出来就归用户，
// 运营写一句理由改派给自己（operator）才能答（C-L1，审读第 2 条）
const questionSchema = z.object({
  question_id: z.string().uuid(),
  kind: z.enum(['tool_approval', 'question', 'ask_before', 'data']),
  text: z.string().min(1).max(4000),
  options: z.array(z.object({ id: z.string(), label: z.string() })),
  allow_free_text: z.boolean(),
  case_id: z.string(),
  step_id: z.string().nullable(),
  asked_at: z.string(),
  title: z.string(),
  request_id: z.string().uuid(),
  label: z.string(),
  draft_id: z.string().uuid(),
  route: z.enum(['user', 'operator']).nullable(),
  route_reason: z.string().nullable(),
  owner_subject: z.string(),
  last_error: z.string().nullable(),
  awaiting_delivery: z.boolean().optional(),
})

export const questionsSchema = z.object({
  contract_version: z.literal(1),
  questions: z.array(questionSchema),
})

export const sentSchema = z.object({
  contract_version: z.literal(1),
  question_id: z.string().uuid(),
  sent: z.boolean(),
})

export const createdDraftSchema = z.object({
  contract_version: z.literal(1),
  draft_id: z.string().uuid(),
  version: z.string(),
  revision: z.number().int(),
  request_version: z.number().int(),
})

export const startedSchema = z.object({ contract_version: z.literal(1), test: testSchema })

export const expertMovedSchema = z.object({
  contract_version: z.literal(1),
  expert_id: z.string().uuid(),
  stage: z.enum(EXPERT_STAGES),
  delivery_error: z.string().nullable().optional(),
})

// 一条用例的产出：成稿与各步交回物（SDD 0037，契约 test-run-case-outputs，运行方给）
const outputCheckSchema = z.object({
  label: z.string().max(200),
  passed: z.boolean().nullable().optional(),
  message: z.string().max(1000).optional(),
})

export const OUTCOMES = [
  'accepted',
  'rejected',
  'failed',
  'over_budget',
  'cancelled',
  'running',
  'not_reached',
] as const

const stepOutputSchema = z.object({
  step_id: z.string().min(1).max(128),
  title: z.string().max(200).optional(),
  current: z.boolean().optional(),
  outcome: z.enum(OUTCOMES),
  artifact: z.unknown().optional(),
  artifact_omitted_bytes: z.number().int().min(0).nullable().optional(),
  returned_raw: z.string().nullable().optional(),
  checks: z.array(outputCheckSchema).max(64).optional(),
})

const deliverableSchema = z.object({
  path: z.string().max(1024),
  text: z.string(),
  truncated: z.boolean().optional(),
  step_id: z.string().max(128).nullable().optional(),
})
const finalOutputSchema = z.object({
  method_id: z.string().min(1).max(48),
  instance_id: z.string().min(1).max(48),
  result: z
    .object({
      id: z.string().uuid(),
      version: z.number().int().min(1),
      digest: z.string().regex(/^[0-9a-f]{64}$/),
    })
    .nullable(),
  artifact: z.unknown().optional(),
  artifact_omitted_bytes: z.number().int().min(0).nullable().optional(),
  deliverable: deliverableSchema.nullable().optional(),
  note: z.string().max(500).nullable().optional(),
})
const caseOutputsSchema = z.object({
  contract: z.literal('knowbot-test-run/v1'),
  run_id: z.string(),
  case_id: z.string().regex(CASE_ID),
  plan_version: z.number().int().min(1).nullable().optional(),
  final_outputs: z.array(finalOutputSchema).max(30).optional(),
  deliverable: deliverableSchema.nullable().optional(),
  deliverable_note: z.string().max(500).nullable().optional(),
  steps: z.array(stepOutputSchema).max(200).optional(),
  error: z.string().max(500).nullable().optional(),
})

export const outputsSchema = z.object({
  contract_version: z.literal(1),
  test_id: z.string().uuid(),
  run_id: z.string(),
  // 创意是在旧说明下同意的：产出不取不显示（审读 10-19）
  consent_needed: z.boolean(),
  cases: z.array(
    z.object({
      case_id: z.string().regex(CASE_ID),
      fetched_at: when,
      note: z.string().nullable(),
      outputs: caseOutputsSchema.nullable(),
    }),
  ),
})

export const manifestSchema = z.object({
  contract_version: z.literal(1),
  draft_id: z.string().uuid(),
  manifest: z.record(z.string(), z.unknown()),
})

export type Idea = z.infer<typeof ideaSchema>
export type Acceptance = z.infer<typeof acceptanceSchema>
export type Version = z.infer<typeof versionSchema>
export type Draft = z.infer<typeof draftSchema>
export type Test = z.infer<typeof testSchema>
export type TestStatus = (typeof TEST_STATUSES)[number]
export type Expert = z.infer<typeof expertSchema>
export type ExpertStage = (typeof EXPERT_STAGES)[number]
export type Summary = z.infer<typeof summarySchema>
export type Detail = z.infer<typeof detailSchema>
export type Counts = z.infer<typeof countsSchema>['counts']
export type Column = keyof Counts
export type AcceptanceItem = z.infer<typeof acceptanceItem>
export type FormalItem = z.infer<typeof formalItem>
export type LightItem = z.infer<typeof lightItem>
export type IncubationItem = z.infer<typeof incubationItem>
export type TestItem = z.infer<typeof testItem>
export type DeliveryItem = z.infer<typeof deliveryItem>
export type Delivery = z.infer<typeof deliverySchema>
export type Question = z.infer<typeof questionSchema>
export type CaseResult = z.infer<typeof caseResultSchema>
export type Answered = z.infer<typeof answeredSchema>
export type Event = z.infer<typeof eventSchema>
export type Outputs = z.infer<typeof outputsSchema>
export type CaseOutputs = z.infer<typeof caseOutputsSchema>
export type StepOutput = z.infer<typeof stepOutputSchema>

const assignment = z
  .object({
    request_id: z.string().uuid(),
    item_id: z.string().uuid(),
    revision: z.number().int().nonnegative(),
    source_revision: z.number().int().positive(),
    assigned: z.boolean(),
    stage: z.enum(['acceptance', 'incubation', 'tests', 'delivery']),
    kind: z.enum(['incubate', 'test', 'rules', 'review', 'return', 'retry']),
    deadline: z.string().nullable(),
    target: z.string().optional(),
    title: z.string().optional(),
  })
  .strict()
export type Assignment = z.infer<typeof assignment>
export const assignmentsSchema = z.object({
  contract_version: z.literal(1),
  items: z.array(assignment),
  verification_pending: z.boolean(),
  next: z.string().uuid().nullable(),
})
export const assignmentReceipt = z.object({
  contract_version: z.literal(1),
  operation_id: z.string().uuid(),
  revision: z.number().int().positive(),
})
