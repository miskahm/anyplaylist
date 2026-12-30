import React from 'react'
export function Logo({ id }) {
  return (
    <svg className={'software ' + id} viewBox="0 0 40 40" aria-hidden="true">
      {id === 'rb' ? (
        <>
          <rect width="40" height="40" rx="9" fill="#17181c" />
          <g stroke="white" fill="none" strokeWidth="1.7">
            <circle cx="20" cy="20" r="13.5" />
            <path d="M7.5 15.4Q20 9.5 32.5 15.4M7.5 24.6Q20 30.5 32.5 24.6M15.4 7.5Q9.5 20 15.4 32.5M24.6 7.5Q30.5 20 24.6 32.5" />
          </g>
        </>
      ) : id === 'serato' ? (
        <>
          <rect width="40" height="40" rx="9" fill="#141518" />
          <g fill="white" transform="rotate(-24 20 20)">
            {[12, 19, 23, 26, 27, 26, 23, 19, 12].map((h, i) => (
              <rect
                key={i}
                x={19 - h / 2 + (i % 3) * 1.1}
                y={7.5 + i * 2.9}
                width={h}
                height="1.85"
                rx=".92"
              />
            ))}
          </g>
        </>
      ) : id === 'traktor' ? (
        <>
          <rect width="40" height="40" rx="9" fill="#181a1d" />
          <circle cx="20" cy="20" r="14" fill="white" />
          <path
            d="M9 10L20 17L31 10M9 30L20 23L31 30M10 9L17 20L10 31M30 9L23 20L30 31"
            fill="#181a1d"
            stroke="#181a1d"
            strokeWidth="2"
          />
          <circle cx="20" cy="20" r="4" fill="white" />
        </>
      ) : id === 'vdj' ? (
        <>
          <rect width="40" height="40" rx="9" fill="#e62625" />
          <circle cx="20" cy="20" r="13.5" stroke="white" strokeWidth="1.7" fill="none" />
          <path fill="white" d="M10 15h5l5 8 5-8h5L20 30zM17 15h6l-3 5z" />
        </>
      ) : id === 'engine' ? (
        <>
          <rect width="40" height="40" rx="9" fill="#16181b" />
          <path
            d="M31 10H15L7 20l8 10h16M8 20h19"
            fill="none"
            stroke="#28e0a1"
            strokeWidth="4"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          <rect width="40" height="40" rx="9" fill="#18191e" />
          <g fill="none" stroke="#ff9724" strokeWidth="3.3">
            <circle cx="20" cy="20" r="13" />
            <path d="M16 32V15l9 13V8" />
          </g>
        </>
      )}
    </svg>
  )
}
// Fixed artwork for the empty file target. The review screen uses only imported data.
function waveform(side, layer) {
  let result = ''
  for (let i = 0; i < 194; i++) {
    const x = 400 + side * (45 + i * 1.82)
    const phase = (i + (side > 0 ? 12 : 0)) % 26
    const pulse = Math.exp(-phase * 0.11)
    const swell = 0.36 + 0.64 * Math.abs(Math.sin(0.044 * i + side * 0.4))
    const noise = Math.sin(i * 54.3 + i * i * 0.181 + side * 2.7 + layer * 7.4) ** 2
    const h = Math.round(
      (2 + (pulse * 28 + 14) * swell * (noise * 0.66 + 0.5)) *
        (1 - i / 203) ** 0.5 *
        (layer ? 0.53 : 1),
    )
    result += 'M' + x.toFixed(2) + ' ' + (74 - h) + 'v' + 2 * h
  }
  return result
}
function Vinyl() {
  return (
    <g transform="translate(400,74)">
      <defs>
        <radialGradient id="disc">
          <stop stopColor="#0d0f12" />
          <stop offset=".93" stopColor="#15181e" />
          <stop offset=".97" stopColor="#040508" />
          <stop offset=".985" stopColor="#525660" />
          <stop offset="1" stopColor="#06070a" />
        </radialGradient>
        <linearGradient id="edge" x2=".8" y2="1">
          <stop stopColor="#d2d7de" />
          <stop offset=".26" stopColor="#464b52" />
          <stop offset=".53" stopColor="#12171d" />
          <stop offset=".78" stopColor="#696a80" />
          <stop offset="1" stopColor="#28293c" />
        </linearGradient>
        <linearGradient id="sticker" x2=".6" y2="1">
          <stop stopColor="#dcff7e" />
          <stop offset="1" stopColor="#a5ef31" />
        </linearGradient>
        <filter id="discShadow" x="-60%" y="-60%" width="220%" height="220%">
          <feDropShadow dx="0" dy="6" stdDeviation="7" floodOpacity=".65" />
        </filter>
      </defs>
      <circle r="60.5" fill="#06070a" filter="url(#discShadow)" />
      <circle r="59" stroke="url(#edge)" strokeWidth="1.5" fill="url(#disc)" />
      {Array.from({ length: 24 }, (_, i) => (
        <circle
          key={i}
          r={25 + i * 1.33}
          stroke={i % 5 === 0 ? '#636672' : '#3e424b'}
          strokeOpacity={i % 4 === 1 ? 0.35 : 0.72}
          strokeWidth=".63"
        />
      ))}
      {[0, 180].map((k) => (
        <g key={k} transform={'rotate(' + k + ')'}>
          {Array.from({ length: 38 }, (_, i) => (
            <path
              key={i}
              transform={'rotate(' + (i * 1.7 - 72) + ')'}
              d="M0 -56L1.86 -55.96L.8 -22L0 -22Z"
              fill="#d9e3f3"
              opacity={0.24 * Math.sin((i / 38) * Math.PI) ** 3}
            />
          ))}
          <path d="M17 -55Q27 -52 35 -46" stroke="#fff" opacity=".22" strokeWidth="1.1" />
        </g>
      ))}
      <circle r="23" fill="#080a0c" stroke="#454751" strokeWidth=".8" />
      <circle r="20" fill="url(#sticker)" stroke="#d0ff6a" />
      <circle r="16.5" stroke="#4e701a" strokeOpacity=".4" strokeWidth=".6" />
      <path
        stroke="#17210d"
        strokeWidth="2.3"
        strokeLinecap="round"
        d="M-9 -5l1-3m2 5 2-8m1 9 3-12m1 11 2-8m1 6 1-3"
        transform="translate(2,-.5)"
      />
      <circle r="2.6" fill="#0c0e0f" stroke="#f6ffda" strokeWidth=".7" />
      <path d="M-8 9h16M-6 11h12M-4 13h8" stroke="#192411" strokeWidth=".85" />
    </g>
  )
}
export function Art() {
  return (
    <svg className="art" viewBox="0 0 800 148" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="spectrum">
          <stop stopColor="#1cd69d" stopOpacity="0" />
          <stop offset=".16" stopColor="#28d4b8" />
          <stop offset=".35" stopColor="#c2fb43" />
          <stop offset=".5" stopColor="#80efcf" />
          <stop offset=".63" stopColor="#5baaff" />
          <stop offset=".83" stopColor="#ae73ff" />
          <stop offset="1" stopColor="#a571ff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="peaks">
          <stop stopColor="#73ffe3" stopOpacity="0" />
          <stop offset=".3" stopColor="#d5ff90" />
          <stop offset=".65" stopColor="#bdedff" />
          <stop offset="1" stopColor="#d084ff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g className="beats">
        {Array.from({ length: 31 }, (_, i) => (
          <path
            key={i}
            d={'M' + (10 + i * 26) + ' 23v102'}
            stroke="currentColor"
            opacity={i % 4 === 3 ? 0.17 : 0.063}
          />
        ))}
        <path d="M10 74h780" opacity=".17" stroke="currentColor" />
      </g>
      <path
        d={waveform(-1, 0) + waveform(1, 0)}
        stroke="url(#spectrum)"
        strokeWidth="1.48"
        strokeLinecap="round"
      />
      <path
        d={waveform(-1, 1) + waveform(1, 1)}
        stroke="url(#peaks)"
        strokeWidth="1.25"
        opacity=".8"
      />
      {[
        [192, '#3fe5be'],
        [582, '#b282ff'],
      ].map(([x, color], i) => (
        <g key={x} transform={'translate(' + x + ',24)'} fill={color}>
          <path d="M0 0v98" stroke={color} opacity=".7" />
          <path d="M0 0h19v12H6l-6 5Z" />
          <text
            x="9.5"
            y="9.5"
            fontSize="10"
            fontFamily="monospace"
            fontWeight="bold"
            textAnchor="middle"
            fill="#12151a"
          >
            {i + 1}
          </text>
        </g>
      ))}
      <Vinyl />
    </svg>
  )
}
