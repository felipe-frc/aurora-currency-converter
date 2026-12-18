/** The rising mark is the initial letter of the wordmark. */
export function Wordmark() {
  return <span className="wordmark" aria-hidden="true">
    <svg viewBox="0 0 234 174" fill="none">
      <defs><linearGradient id="meridian-gold" x2="1" y2="0.5">
        <stop stopColor="#a56d25"/><stop offset=".6" stopColor="#d4a85e"/><stop offset="1" stopColor="#f8e1ae"/>
      </linearGradient></defs>
      <path fill="url(#meridian-gold)" d="M1 167 55 10 119 88 204 0V150H171V57L119 131 67 64 41 138Z"/>
      <path fill="#d4a85e" d="M114 132 138 123V152H114ZM147 111 171 99V152H147Z"/>
      <path fill="currentColor" d="M0 172Q90 98 233 57Z"/>
    </svg><span>eridian</span><small>Global Financial Intelligence</small>
  </span>;
}
