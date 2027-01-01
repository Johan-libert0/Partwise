import { Empty, LinkButton } from '../components/ui.tsx'

export default function NotFound() {
  return <div className="card"><Empty page title="This page does not exist"><p>The link may be old or mistyped.</p><LinkButton className="btn main-action" to="/markets" viewTransition>See all markets</LinkButton></Empty></div>
}
