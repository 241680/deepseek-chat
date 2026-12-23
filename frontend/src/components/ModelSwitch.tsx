import type { ModelInfo } from '../api'

type Props = { models: ModelInfo[]; value: string; onChange: (key: string) => void; disabled?: boolean }

export default function ModelSwitch({ models, value, onChange, disabled }: Props) {
  return (
    <div className="model-switch" role="radiogroup" aria-label="模型切换">
      {models.map((m) => (
        <button
          key={m.key}
          role="radio"
          aria-checked={value === m.key}
          className={`model-pill ${value === m.key ? 'active' : ''}`}
          onClick={() => onChange(m.key)}
          disabled={disabled}
          title={m.api_model}
        >
          {m.label.replace('DeepSeek-', '')}
        </button>
      ))}
    </div>
  )
}
