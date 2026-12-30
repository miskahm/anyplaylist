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
function wave(i, side) {
  const h =
    4 +
    Math.pow(Math.sin(i * 3.13 + side * 2.2 + i * i * 0.49), 2) *
      (0.3 + 0.7 * Math.sin(i * 0.22 + side) ** 2) *
      64 *
      (1 - i / 59) ** 0.65
  return (
    <rect
      key={i}
      x={260 + side * (38 + i * 4.05) - 1.2}
      y={58 - h / 2}
      width="2.4"
      height={h}
      rx="1.2"
      fill={side === 1 ? '#8a6bff' : '#347aff'}
      opacity={0.88 * (1 - i / 55) ** 1.3}
    />
  )
}
export function Art() {
  return (
    <svg className="art" viewBox="0 0 520 115" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="paper" x2=".3" y2="1">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#edf3ff" />
        </linearGradient>
        <linearGradient id="fold" x2=".8" y2="1">
          <stop stopColor="#e9f1ff" />
          <stop offset="1" stopColor="#adc5ff" />
        </linearGradient>
        <linearGradient id="back" x2=".9" y2="1">
          <stop stopColor="#8cbaff" />
          <stop offset="1" stopColor="#335efa" />
        </linearGradient>
        <linearGradient id="music" x2=".85" y2="1">
          <stop stopColor="#5c94ff" />
          <stop offset="1" stopColor="#2e4ef7" />
        </linearGradient>
        <filter id="shadow" x="-60%" y="-50%" width="220%" height="220%">
          <feDropShadow dx="0" dy="6" stdDeviation="5" floodColor="#2145b4" floodOpacity=".19" />
        </filter>
      </defs>
      {[-1, 1].map((side) => (
        <g key={side}>{Array.from({ length: 54 }, (_, i) => wave(i, side))}</g>
      ))}
      <g filter="url(#shadow)">
        <rect
          x="223"
          y="23"
          width="57"
          height="72"
          rx="9"
          fill="url(#back)"
          transform="rotate(-14 251 59)"
        />
        <g transform="rotate(8 266 56)">
          <path
            d="M244 15H278L298 35V86Q298 96 288 96H244Q234 96 234 86V25Q234 15 244 15"
            fill="url(#paper)"
            stroke="#afc7ff"
            strokeWidth="1.2"
          />
          <path d="M277 15L298 36H285Q277 36 277 28Z" fill="url(#fold)" />
          <path
            d="M258 51Q258 48 261 47L280 42Q283 41 283 44V69C283 76 270 79 269 72C268 67 274 64 279 65V51L262 55V74C262 81 249 84 248 77C247 72 253 69 258 70Z"
            fill="url(#music)"
          />
        </g>
      </g>
      <path d="M202 17q1 7 7 8-6 1-7 8-1-7-7-8 6-1 7-8" fill="#70a2ff" />
      <path d="M321 76q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9" fill="#9a85ff" />
      <circle cx="313" cy="23" r="2.6" fill="#a898ff" />
      <circle cx="211" cy="89" r="2" fill="#6ba6ff" />
    </svg>
  )
}
