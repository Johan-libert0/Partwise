import { LinkButton } from '../components/ui.tsx'

/** The front page. It is not in the side menu: the logo leads here from everywhere. It says what the site is and nothing more; everything else has its own page. */
export default function Home() {
  return (
    <section className="hero">
      <h1>Split a stock. Trade its parts.</h1>
      <p>Each market divides one token into parts you hold in your own wallet. Buy only the part you believe in. A full set always converts back into the token.</p>
      <div className="row wrap"><LinkButton className="btn main-action" to="/markets" viewTransition>View markets</LinkButton><LinkButton className="btn" to="/help" viewTransition>How it works</LinkButton></div>
    </section>
  )
}
