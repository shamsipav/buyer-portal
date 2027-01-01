<script lang="ts">
  let { id }: { id: number } = $props()
  const uid = $props.id()
  const fill = $derived('url(#' + uid + ')')
</script>

<svg class="product" viewBox="0 0 64 64" aria-hidden="true">
  <defs>
    <linearGradient id={uid} x1="0" y1="0" x2="0" y2="1">
      <stop stop-color="#bd4b1a" /><stop offset=".12" stop-color="#f98238" />
      <stop offset=".29" stop-color="#ffb273" /><stop offset=".5" stop-color="#f87326" />
      <stop offset=".85" stop-color="#ce4815" /><stop offset="1" stop-color="#8f3211" />
    </linearGradient>
  </defs>
  <ellipse cx="32" cy="52" rx="20" ry="2.7" fill="#1e293b" opacity=".09" />
  {#snippet pipe(x: number, y: number, angle: number, length: number, size: number)}
    <g transform="translate({x} {y}) rotate({angle}) scale({size})">
      <path d="M0 -12 H{length} a5 12 0 0 1 0 24 H0Z" {fill} />
      <path d="M0 -14H9a6 14 0 0 1 0 28H0Z" {fill} stroke="#a8491c" stroke-width=".5" />
      <ellipse rx="6" ry="14" fill="#ff9c58" />
      <ellipse rx="5" ry="12.5" fill="#8c371a" />
      <ellipse cx="-1" rx="3.9" ry="10.7" fill="#4c251b" />
    </g>
  {/snippet}
  {#if [1, 2, 8].includes(id)}
    {@render pipe(12, 43, -30, id === 2 ? 37 : 48, id === 8 ? 1.08 : 1)}
  {:else if id === 3 || id === 4}
    <g transform="rotate(-14 32 32)">
      {@render pipe(36, 40, id === 3 ? -54 : -81, 24, 1)}
      {@render pipe(13, 39, 0, 25, 1)}
    </g>
  {:else if id === 5 || id === 10}
    {@render pipe(13, 42, -21, 40, 1)}
    {@render pipe(43, 17, 123, 23, 0.87)}
  {:else if id === 7}
    {@render pipe(23, 35, -22, 12, 1.42)}
  {:else if id === 9}
    {@render pipe(12, 42, -22, 42, 0.94)}
    <g transform="rotate(-20 32 32)">
      <rect x="18" y="18" width="29" height="27" rx="5" {fill} />
      <rect x="15" y="15" width="35" height="9" rx="3" fill="#303c4e" />
      <rect x="23" y="11" width="15" height="5" rx="2" fill="#d45120" />
    </g>
  {:else}
    {@render pipe(19, 40, -30, 27, 1.25)}
  {/if}
</svg>
