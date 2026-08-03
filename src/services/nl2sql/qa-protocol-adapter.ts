import type {
  ClarificationAnswer,
  ClarificationOption,
  ClarificationQuestion,
} from './types'

export const MISSING_OPTION_TEXT =
  "Missing desired option — the correct answer isn't listed here"
export const BAD_QUESTION_TEXT =
  "This question itself doesn't make sense for what's being asked"

export interface QaProtocolQuestion {
  question_type: 'choice' | 'fill_in' | 'ranking' | 'grouping'
  text: string
  multi?: boolean
  options?: string[]
}

export type QaProtocolAnswer =
  | { selected_indices: number[] }
  | { value: string }
  | { order: number[] }
  | { groups: Record<string, number[]>; escape_index?: number }

export function mapQaProtocolQuestion(
  question: QaProtocolQuestion,
  id: string,
): ClarificationQuestion {
  if (question.question_type === 'fill_in') {
    return {
      id,
      type: 'text',
      prompt: question.text,
      placeholder: 'Example: 10',
      required: true,
      maxWords: 5,
    }
  }

  const { realOptions, escapeOptions } = splitProtocolOptions(question.options ?? [])

  if (question.question_type === 'choice') {
    return {
      id,
      type: question.multi ? 'multi_choice' : 'single_choice',
      prompt: question.text,
      options: realOptions,
      escapeOptions,
      required: true,
    }
  }

  if (question.question_type === 'ranking') {
    return {
      id,
      type: 'ranking',
      prompt: question.text,
      options: realOptions,
      escapeOptions,
      required: true,
    }
  }

  if (question.question_type === 'grouping') {
    return {
      id,
      type: 'grouping',
      prompt: question.text,
      options: realOptions,
      escapeOptions,
      required: true,
      initialGroups: ['Group A', 'Group B'],
    }
  }

  throw new Error('Unsupported QA protocol question type.')
}

export function serializeQaProtocolAnswer(answer: ClarificationAnswer): QaProtocolAnswer {
  if (answer.source === 'choice') {
    return { selected_indices: answer.selectedIndices }
  }

  if (answer.source === 'text') {
    return { value: answer.value }
  }

  if (answer.source === 'ranking') {
    return { order: answer.order }
  }

  const escapeIndex =
    answer.escapeOptionId === undefined
      ? undefined
      : Number(answer.escapeOptionId.replace(/^escape-/, ''))
  return {
    groups: answer.backendGroups,
    ...(Number.isInteger(escapeIndex) ? { escape_index: escapeIndex } : {}),
  }
}

export function isFillInValueValid(value: string, maxWords = 5) {
  const words = value.trim().split(/\s+/).filter(Boolean)
  return words.length > 0 && words.length <= maxWords
}

function splitProtocolOptions(options: string[]) {
  const realOptions: ClarificationOption[] = []
  const escapeOptions: ClarificationOption[] = []

  options.forEach((option, index) => {
    const kind = getOptionKind(option)
    const mapped = {
      id: kind === 'real' ? `option-${index}` : `escape-${index}`,
      label: getOptionLabel(option, kind),
      value: option,
      backendIndex: index,
      kind,
    } satisfies ClarificationOption

    if (kind === 'real') {
      realOptions.push(mapped)
    } else {
      escapeOptions.push(mapped)
    }
  })

  return { realOptions, escapeOptions }
}

function getOptionKind(option: string): ClarificationOption['kind'] {
  if (option === MISSING_OPTION_TEXT) return 'missing_option'
  if (option === BAD_QUESTION_TEXT) return 'bad_question'
  return 'real'
}

function getOptionLabel(option: string, kind: ClarificationOption['kind']) {
  if (kind === 'missing_option') return MISSING_OPTION_TEXT
  if (kind === 'bad_question') return BAD_QUESTION_TEXT
  return option
}
