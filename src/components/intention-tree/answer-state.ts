import type {
  ClarificationAnswer,
  ClarificationQuestion,
} from '../../services/nl2sql/types'

export function answerUsesEscapeOption(
  question: ClarificationQuestion,
  answer: ClarificationAnswer,
) {
  if (answer.source === 'text') return false
  const escapeIds = new Set(
    'escapeOptions' in question
      ? question.escapeOptions
          .filter((option) => option.kind !== 'real')
          .map((option) => option.id)
      : [],
  )
  if (answer.source === 'choice') {
    return answer.selectedOptionIds.some((optionId) => escapeIds.has(optionId))
  }
  return Boolean(answer.escapeOptionId && escapeIds.has(answer.escapeOptionId))
}
