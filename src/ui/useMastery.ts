import { useMemo } from 'react'
import { masteryMap, useStore } from '../lib/store'
export function useMastery() { const read = useStore(s => s.read), attempts = useStore(s => s.attempts); return useMemo(() => masteryMap({ read, attempts }), [read, attempts]) }
