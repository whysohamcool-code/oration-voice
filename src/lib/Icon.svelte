<script lang="ts">
  type Name = 'mic' | 'stop' | 'today' | 'practise' | 'you' | 'sound'
  let { name, size = 22 }: { name: Name; size?: number } = $props()

  const PATHS: Record<Name, string> = {
    mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z M5 11a7 7 0 0 0 14 0 M12 18v3 M8.5 21h7',
    stop: 'M8 7h8a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z',
    today: 'M4 11.5 12 5l8 6.5 M6.5 10v9h11v-9',
    practise: 'M5 5h14v10H11l-4.5 4v-4H5Z M9 9h6 M9 12h4',
    you: 'M6 20v-7 M12 20V4 M18 20v-10',
    sound: 'M4 10v4h3l5 4V6L7 10Z M16 9a4 4 0 0 1 0 6 M18.5 6.5a7.5 7.5 0 0 1 0 11',
  }
</script>

<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"
     fill={name === 'stop' ? 'currentColor' : 'none'} stroke="currentColor"
     stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  <path d={PATHS[name]} />
</svg>
