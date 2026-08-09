import { BAD_QUESTION_TEXT, MISSING_OPTION_TEXT, mapQaProtocolQuestion } from '../services/nl2sql/qa-protocol-adapter'
import type {
  ClarificationAnswer,
  ClarificationQuestion,
  IntentionTreeEdge,
  IntentionTreeNode,
  IntentionTreeSnapshot,
} from '../services/nl2sql/types'

export const PANCREAS_QUERY =
  "I need the pancreas waiting list, sorted correctly for all the pending matches. Show me the patient's ID, region, urgency status, the HLA mismatch number, and their rank."

export const PANCREAS_GT_SQL = `WITH PancreasMatches AS (
    SELECT
        tm."recip_ref_reg",
        ad."allc_region",
        c."med_urgency",
        cm."hla_mis_count",
        CASE
            WHEN c."med_urgency" = 'Status 1A' THEN 1
            WHEN c."med_urgency" = 'Status 1B' THEN 2
            WHEN c."med_urgency" IN ('Status 2', '2') THEN 3
            WHEN c."med_urgency" IN ('Status 3', '3') THEN 4
            ELSE 5
        END AS urgency_level
    FROM transplant_matching tm
    JOIN clinical c
    ON tm."recip_ref_reg" = c."clin_recip_registry"
    JOIN compatibility_metrics cm
    ON tm."match_rec_registry" = cm."match_comp_registry"
    JOIN allocation_details ad
    ON tm."match_rec_registry" = ad."allc_match_registry"
    WHERE tm."org_spec" = 'Pancreas'
    AND tm."match_status" = 'Pending'
)
SELECT
    pm.recip_ref_reg,
    pm.allc_region,
    pm.med_urgency,
    pm.hla_mis_count,
    RANK() OVER (
        PARTITION BY pm.allc_region
        ORDER BY pm.urgency_level ASC, pm.hla_mis_count ASC
    ) AS allocation_rank
FROM PancreasMatches pm
ORDER BY pm.allc_region, allocation_rank;`

export const PANCREAS_RESULT_ROWS = [
  {
    recip_ref_reg: 'R700574',
    allc_region: 'Region_1',
    med_urgency: '3',
    hla_mis_count: 2,
    allocation_rank: 1,
  },
  {
    recip_ref_reg: 'R190279',
    allc_region: 'Region_10',
    med_urgency: 'Status 1B',
    hla_mis_count: 4,
    allocation_rank: 1,
  },
  {
    recip_ref_reg: 'R433341',
    allc_region: 'Region_10',
    med_urgency: '3',
    hla_mis_count: 3,
    allocation_rank: 2,
  },
  {
    recip_ref_reg: 'R902834',
    allc_region: 'Region_2',
    med_urgency: 'Status 1A',
    hla_mis_count: 4,
    allocation_rank: 1,
  },
  {
    recip_ref_reg: 'R793905',
    allc_region: 'Region_2',
    med_urgency: '2',
    hla_mis_count: 1,
    allocation_rank: 2,
  },
]

const escapeOptions = [MISSING_OPTION_TEXT, BAD_QUESTION_TEXT]

function choice(id: string, prompt: string, options: string[], multi = false) {
  return mapQaProtocolQuestion(
    { question_type: 'choice', text: prompt, multi, options: [...options, ...escapeOptions] },
    id,
  )
}

function ranking(id: string, prompt: string, options: string[]) {
  return mapQaProtocolQuestion(
    { question_type: 'ranking', text: prompt, options: [...options, ...escapeOptions] },
    id,
  )
}

function grouping(
  id: string,
  prompt: string,
  options: string[],
  initialGroups: string[],
) {
  const question = mapQaProtocolQuestion(
    { question_type: 'grouping', text: prompt, options: [...options, ...escapeOptions] },
    id,
  )
  if (question.type === 'grouping') question.initialGroups = initialGroups
  return question
}

export const pancreasQuestions: ClarificationQuestion[] = [
  choice('question-1', 'Which data source should identify “pancreas” in the waiting list?', [
    'Organ types supported by an organ bank (organ_banks.organ_types_stored)',
    'Matched organ type (transplant_matching.org_spec)',
    'Surgeon transplant specialty (surgeons.sub_specialty)',
    'Recipient diagnosis text (clinical.diag_detail)',
    'Organ quality score (risk_evaluation.org_qual_val)',
  ]),
  choice('question-2', 'Which “pending” status should define the pending matches?', [
    'Crossmatch lab test result (recipients_immunology.cross_result)',
    'Financial clearance status (administrative_and_review.fin_clear_val)',
    'Match workflow status (transplant_matching.match_status)',
    'Expert review status (administrative_and_review.exp_rev_stat_val)',
    'Insurance approval status (administrative_and_review.ins_appro_val)',
  ]),
  choice('question-3', 'Which identifier should be shown as the patient’s ID?', [
    'Match record ID (transplant_matching.match_rec_registry)',
    'Donor registry reference (transplant_matching.donor_ref_reg)',
    'Recipient registry reference from the match (transplant_matching.recip_ref_reg)',
    'Recipient demographics registry ID (recipients_demographics.recip_registry)',
    'Allocation recipient reference (allocation_details.recip_ref_reg)',
  ]),
  choice('question-4', 'Which field should define the patient’s region or local area?', [
    'Donor country or nationality (demographics.nation_ref)',
    'Allocation region for the match (allocation_details.allc_region)',
    'Recovery center code (administrative_and_review.rec_cen_code)',
    'Transplant center code (administrative_and_review.tx_cen_code)',
    'Geographic transport distance (compatibility_metrics.distance)',
  ]),
  choice('question-5', 'Which field stores the patient’s exact medical urgency status?', [
    'Allocation priority score (risk_evaluation.alloc_prio_val)',
    'Medical urgency status (clinical.med_urgency)',
    'Matching level classification (transplant_matching.level_val)',
    'Functional status assessment (recipients_immunology.func_status)',
    'Inter-hospital transfer urgency level (InterHospitalTransfer.medical_urgency_level)',
  ]),
  choice('question-6', 'Which HLA mismatch value should be shown?', [
    'Donor HLA-A typing value (hla_info.hla_a_val)',
    'Donor HLA-B typing value (hla_info.hla_b_val)',
    'Recipient HLA profile JSON (recipients_immunology.hlaprofile)',
    'HLA mismatch count for the match (compatibility_metrics.hla_mis_count)',
    'Immunological compatibility score (compatibility_metrics.compatscores)',
  ]),
  choice('question-7', 'How should the final rows be ordered?', [
    'Patient ID, then region',
    'HLA mismatch count, then urgency status',
    'Allocation rank only',
    'Allocation region, then allocation rank',
    'Urgency status, then HLA mismatch count',
  ]),
  choice(
    'question-8-1',
    'How should the Allocation Policy be defined?',
    [
      'Medical urgency status (clinical.med_urgency)',
      'HLA mismatch count (compatibility_metrics.hla_mis_count)',
    ],
    true,
  ),
  ranking('question-8-2', 'Please rank the Allocation Policy fields in precedence order.', [
    'Medical urgency status (clinical.med_urgency)',
    'HLA mismatch count (compatibility_metrics.hla_mis_count)',
  ]),
  grouping(
    'question-8-3',
    'What should be the priority order of the clinical.med_urgency values?',
    ['Status 1A', 'Status 1B', 'Status 2', 'Status 3', '2', '3'],
    ['Priority 1', 'Priority 2', 'Priority 3', 'Priority 4', 'Priority 5 (other)'],
  ),
  choice('question-8-4', 'How should clinical.med_urgency be shown in the final output?', [
    'Use the previously defined normalized urgency tiers',
    'Use a new normalization supplied in a follow-up answer',
    'As is, without any normalization',
  ]),
  choice('question-8-5', 'Should clinical.med_urgency be sorted ascending or descending?', [
    'Ascending (Status 1A first, then Status 1B, then Status 2/2, then Status 3/3, then other)',
    'Descending (other first, then Status 3/3, then Status 2/2, then Status 1B, then Status 1A)',
  ]),
  choice('question-8-6', 'How should records be ordered by HLA mismatch count?', [
    'Fewer HLA mismatches first (compatibility_metrics.hla_mis_count ascending)',
    'More HLA mismatches first (compatibility_metrics.hla_mis_count descending)',
  ]),
  choice('question-8-7', 'How should equal urgency tiers and HLA mismatch counts be ordered?', [
    'Do not break ties',
    'Answer in a follow-up fill-in question',
  ]),
  choice('question-9-1', 'Should the rank be computed globally or within a local area?', [
    'Globally across all pending pancreas matches',
    'Separately within each allocation region (allocation_details.allc_region)',
    'Separately within each transplant center (administrative_and_review.tx_cen_code)',
    'Separately within each recovery center (administrative_and_review.rec_cen_code)',
    'Separately within each donor country (demographics.nation_ref)',
  ]),
  choice('question-9-2', 'How should tied recipients receive rank values?', [
    'Give them the same rank and skip subsequent rank numbers after ties (RANK)',
    'Give every recipient a unique sequential rank (ROW_NUMBER)',
    'Give them the same rank without skipping subsequent numbers (DENSE_RANK)',
    'Use allocation_details.allc_seq_num directly',
  ]),
]

const topLevelLabels = [
  '1. Get pancreas waiting list',
  '2. Include only pending matches',
  "3. Show the patient's ID",
  '4. Show what region they’re in',
  '5. Show exact urgency status',
  '6. Show the HLA mismatch number',
  '7. Order final output',
  '8. Sort correctly according to Allocation Policy',
  '9. Show their rank',
]

const nestedLabels = [
  '8.1. Allocation Policy definition',
  '8.2. Precedence order',
  '8.3. Urgency value precedence',
  '8.4. Urgency output format',
  '8.5. Urgency sort direction',
  '8.6. HLA mismatch sort direction',
  '8.7. Tie-breaking',
  '9.1. Rank partition scope',
  '9.2. Rank function and tie semantics',
]

const sqlSnippets = [
  "transplant_matching.org_spec = 'Pancreas'",
  "transplant_matching.match_status = 'Pending'",
  'transplant_matching.recip_ref_reg',
  'allocation_details.allc_region',
  'clinical.med_urgency',
  'compatibility_metrics.hla_mis_count',
  'ORDER BY allocation_details.allc_region, allocation_rank',
]

export function buildPancreasSnapshot(
  step: number,
  _answers: ClarificationAnswer[] = [],
): IntentionTreeSnapshot {
  const safeStep = Math.max(0, Math.min(step, pancreasQuestions.length))
  const nodes: IntentionTreeNode[] = topLevelLabels.map((label, index) => ({
    id: `intention-${index + 1}`,
    kind: 'intention',
    label,
    order: index + 1,
  }))
  const edges: IntentionTreeEdge[] = []

  pancreasQuestions.slice(0, Math.min(safeStep + 1, pancreasQuestions.length)).forEach(
    (question, index) => {
      const nestedIndex = index - 7
      let parentId = `intention-${index + 1}`
      if (nestedIndex >= 0) {
        const topLevel = index < 14 ? 8 : 9
        const subNumber = index < 14 ? nestedIndex + 1 : nestedIndex - 6
        parentId = `intention-${topLevel}-${subNumber}`
        nodes.push({
          id: parentId,
          kind: 'intention',
          parentId: `intention-${topLevel}`,
          label: nestedLabels[nestedIndex]!,
          order: subNumber,
        })
        edges.push({
          id: `edge-intention-${topLevel}-${subNumber}`,
          source: `intention-${topLevel}`,
          target: parentId,
          order: subNumber,
        })
      }

      const nodeId = `tree-${question.id}`
      nodes.push({
        id: nodeId,
        kind: 'question',
        parentId,
        questionId: question.id,
        prompt: question.prompt,
        state: safeStep < pancreasQuestions.length && index === safeStep ? 'answering' : 'answered',
        order: index + 1,
        ...(sqlSnippets[index] ? { sqlSnippet: sqlSnippets[index] } : {}),
      })
      edges.push({
        id: `edge-${question.id}`,
        source: parentId,
        target: nodeId,
        order: index + 1,
      })
    },
  )

  return { revision: safeStep, nodes, edges }
}
