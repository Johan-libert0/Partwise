import { explorer } from '../lib/config.ts'
import { dismiss, useJobs } from '../lib/tx.ts'
import { Icon } from './ui.tsx'
import { Lines } from './Waves.tsx'

/** Shows each wallet step as it happens. */
export function Jobs() {
  const jobs = useJobs()
  return (
    <div className="jobs" role="status" aria-live="polite">
      {jobs.map((j) => {
        const text = j.message ?? { checking: 'Checking the transaction…', wallet: 'Confirm in your wallet.', waiting: 'Waiting for the network…', done: 'Done.', failed: 'Something went wrong.' }[j.phase]
        const link = j.hash && explorer(`tx/${j.hash}`)
        return (
          <div className="job" key={j.id} data-phase={j.phase}>
            <Lines />
            <div className="row between"><h3>{j.title}</h3><button type="button" className="icon-btn" style={{ width: 32, height: 32 }} onClick={() => dismiss(j.id)} aria-label="Hide this notice"><Icon name="close" size={18} /></button></div>
            {j.steps.length > 1 && j.phase !== 'done' && <p className="small muted">Step {Math.min(j.at + 1, j.steps.length)} of {j.steps.length}: {j.steps[Math.min(j.at, j.steps.length - 1)]}</p>}
            <div className="progress" aria-hidden="true">{j.steps.map((s, i) => <span key={s} data-s={i < j.at ? 'done' : i === j.at && j.phase !== 'failed' ? 'now' : ''} />)}</div>
            <p className={j.phase === 'failed' ? 'bad' : 'small'}>{text}</p>
            {link && <a className="small" href={link} target="_blank" rel="noreferrer">View transaction</a>}
          </div>
        )
      })}
    </div>
  )
}
