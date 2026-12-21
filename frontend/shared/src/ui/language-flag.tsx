// Inline vectors keep country flags visible on Windows as well as phones.
export function LanguageFlag({ country, className = '' }: { country: 'US' | 'EG'; className?: string }) {
  return <svg className={`have-language-flag ${className}`} data-country={country} viewBox="0 0 60 40" width="24" height="16" aria-hidden="true" focusable="false">
    {country === 'US' ? <>
      <path fill="#fff" d="M0 0h60v40H0z"/>
      {Array.from({length:7},(_,row)=><path key={row} fill="#b31942" d={`M0 ${row*80/13}h60v${40/13}H0z`}/>)}
      <path fill="#0a3161" d="M0 0h25v21.54H0z"/>
      {Array.from({length:9},(_,row)=>Array.from({length:row%2?5:6},(_,column)=><path key={`${row}-${column}`} fill="#fff" transform={`translate(${2.1+column*4.15+(row%2?2.075:0)} ${1.5+row*2.3})`} d="m0-1 .3.7.8.1-.6.5.2.8L0 .7l-.7.4.2-.8-.6-.5.8-.1z"/>))}
    </> : <>
      <path fill="#ce1126" d="M0 0h60v13.34H0z"/>
      <path fill="#fff" d="M0 13.33h60v13.34H0z"/>
      <path fill="#000" d="M0 26.66h60V40H0z"/>
      <g fill="#c5a13b"><path d="m30 16 2 1v2l4-2v7l-4-2v3h-4v-3l-4 2v-7l4 2v-2z"/><path d="M27 25h6v1h-6z"/></g>
      <path fill="#fff" d="M29 19h2v3h-2z"/>
    </>}
  </svg>;
}
