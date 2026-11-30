/**
 * What Kivviq supports today. One list, used by the landing page and the
 * instructions page, so the two can never disagree.
 */

export type LanguageStatus = 'available' | 'github'

export interface LanguageEntry {
  name: string
  how: string
  status: LanguageStatus
}

export const LANGUAGES: LanguageEntry[] = [
  { name: 'Python',        how: 'Model calls are captured automatically',          status: 'available' },
  { name: 'TypeScript',    how: 'Wrap your Anthropic, OpenAI or Gemini client',    status: 'github' },
  { name: 'Go',            how: 'Record model calls with run.LLMCall',             status: 'github' },
  { name: 'Java',          how: 'Record model calls with run.llmCall',             status: 'github' },
  { name: 'C# / .NET',     how: 'Record model calls with run.LlmCallAsync',        status: 'github' },
]

export const STATUS_LABEL: Record<LanguageStatus, string> = {
  available: 'Available',
  github: 'From GitHub',
}

/** Captured automatically in Python. */
export const PROVIDERS: string[] = [
  'OpenAI',
  'Anthropic',
  'Google Gemini',
  'Mistral',
  'Ollama',
  'Amazon Bedrock',
]

/** Reached through the OpenAI client by changing its base URL. */
export const OPENAI_COMPATIBLE: string[] = [
  'DeepSeek',
  'Groq',
  'Together',
  'Fireworks',
  'OpenRouter',
  'xAI',
  'Perplexity',
  'Azure OpenAI',
]
