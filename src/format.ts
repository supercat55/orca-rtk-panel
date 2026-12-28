export function formatTokens(tokens: number): string {
  if (!Number.isFinite(tokens)) return '0'
  const sign = tokens < 0 ? '-' : ''
  const abs = Math.abs(tokens)
  if (abs >= 1_000_000) {
    const scaled = abs / 1_000_000
    return `${sign}${scaled >= 100 ? scaled.toFixed(0) : scaled.toFixed(1).replace(/\.0$/, '')}M`
  }
  if (abs >= 1_000) {
    const scaled = abs / 1_000
    return `${sign}${scaled >= 100 ? scaled.toFixed(0) : scaled.toFixed(1).replace(/\.0$/, '')}K`
  }
  return `${sign}${Math.round(abs)}`
}

export function formatPercent(pct: number, decimals = 1): string {
  if (!Number.isFinite(pct) || pct === 0) return '0%'
  const fixed = pct.toFixed(decimals)
  return `${fixed.replace(/\.0+$/, '')}%`
}
