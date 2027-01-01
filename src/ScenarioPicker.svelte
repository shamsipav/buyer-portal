<script lang="ts">
  import {
    Check,
    ChevronDown,
    FileCheck2,
    Inbox,
    PackageCheck,
    PackageSearch,
    SlidersHorizontal,
    Truck,
  } from '@lucide/svelte'
  import { scenarios, type Scenario } from './order'

  let { scenario, onselect }: { scenario: Scenario; onselect: (next: Scenario) => void } = $props()
  const id = $props.id()
  const icons = {
    received: Inbox,
    selection: PackageSearch,
    offer: FileCheck2,
    paid: PackageCheck,
    shipped: Truck,
  }
  const choices = scenarios.map((item) => ({ ...item, Icon: icons[item.id] }))
  let root: HTMLDivElement
  let trigger: HTMLDivElement
  let list: HTMLDivElement
  let open = $state(false)
  let active = $state(0)
  const selected = $derived(scenarios.findIndex((item) => item.id === scenario.id))
  const last = scenarios.length - 1

  // Keep focus on the combobox. Only the popup should scroll in a short viewport.
  $effect(() => {
    if (!open) return
    const row = list.children[active] as HTMLElement
    const top = row.offsetTop - 6
    const bottom = row.offsetTop + row.offsetHeight + 6
    if (top < list.scrollTop) list.scrollTop = top
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight
  })

  function toggle() {
    trigger.focus({ preventScroll: true })
    active = selected
    open = !open
  }

  function choose(index: number) {
    open = false
    trigger.focus({ preventScroll: true })
    if (index !== selected) onselect(scenarios[index])
  }

  function dismiss(event: Event) {
    if (open && !event.composedPath().includes(root)) open = false
  }

  function navigate(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.isComposing) return
    const key = event.key
    if (key === 'Tab' || key === 'Escape') {
      if (open && key === 'Escape') event.preventDefault()
      open = false
      return
    }
    if (!['Enter', ' ', 'Home', 'End', 'ArrowUp', 'ArrowDown'].includes(key)) return
    event.preventDefault()
    if (key === 'Enter' || key === ' ') {
      if (!event.repeat) open ? choose(active) : toggle()
      return
    }
    if (key === 'Home') active = 0
    else if (key === 'End') active = last
    else if (!open) active = selected
    else active = Math.max(0, Math.min(last, active + (key === 'ArrowDown' ? 1 : -1)))
    open = true
  }
</script>

<svelte:window onpointerdown={dismiss} onfocusin={dismiss} />

<div class="demo" bind:this={root}>
  <div
    bind:this={trigger}
    role="combobox"
    tabindex="0"
    aria-label="Демо-сценарий"
    aria-describedby="{id}-value"
    aria-controls="{id}-list"
    aria-expanded={open}
    aria-activedescendant={open ? id + '-' + active : undefined}
    onclick={toggle}
    onkeydown={navigate}
  >
    <SlidersHorizontal size={16} aria-hidden="true" />
    <span>Демо<span class="suffix">-сценарий</span></span>
    <ChevronDown size={15} aria-hidden="true" />
  </div>
  <span class="sr" id="{id}-value">{scenario.title}</span>
  <div hidden={!open} bind:this={list} id="{id}-list" role="listbox" aria-label="Демо-сценарий">
    {#each choices as item, index (item.id)}
      <button
        type="button"
        tabindex="-1"
        id="{id}-{index}"
        role="option"
        aria-selected={index === selected}
        class={{ highlighted: active === index }}
        onmousedown={(event) => event.preventDefault()}
        onclick={() => choose(index)}
      >
        <item.Icon size={18} aria-hidden="true" />
        <span>{item.title}</span>
        {#if index === selected}<Check size={17} strokeWidth={2.5} aria-hidden="true" />{/if}
      </button>
    {/each}
  </div>
</div>

<style>
  .demo {
    position: relative;
    flex: none;
    margin-left: auto;
  }
  [role='combobox'] {
    display: flex;
    align-items: center;
    gap: 8px;
    border: 1px solid #dce3ee;
    background: white;
    color: #485973;
    border-radius: 9px;
    font-size: 13px;
    font-weight: 550;
    min-height: 40px;
    padding: 7px 12px;
    cursor: pointer;
    user-select: none;
  }
  [role='combobox']:hover,
  [aria-expanded='true'] {
    background: #f6f9ff;
    color: #174ed8;
    border-color: #9bb5ff;
  }
  [aria-expanded='true'] :global(svg:last-child) {
    transform: rotate(180deg);
  }
  [role='listbox'] {
    position: absolute;
    z-index: 10;
    right: 0;
    top: calc(100% + 8px);
    width: min(268px, 100vw - 32px);
    padding: 6px;
    border: 1px solid var(--line);
    border-radius: 14px;
    box-shadow:
      0 12px 36px #19356520,
      0 2px 6px #1935650a;
    background: white;
    max-height: calc(100dvh - 80px);
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  [role='option'] {
    width: 100%;
    min-height: 46px;
    padding: 10px 12px;
    border-radius: 8px;
    gap: 10px;
    text-align: left;
    font-size: 14px;
    font-weight: 500;
  }
  [role='option'] span {
    flex: 1;
  }
  [role='option'] :global(svg:first-child) {
    color: var(--muted);
  }
  [role='option']:hover,
  .highlighted {
    background: #f3f6fb;
    color: #18233b;
  }
  [aria-selected='true'] {
    background: var(--soft);
    color: #174ed8;
    font-weight: 600;
  }
  [aria-selected='true'] :global(svg:first-child) {
    color: inherit;
  }
  [role='combobox']:focus-visible ~ [role='listbox'] .highlighted {
    outline: 2px solid var(--blue);
    outline-offset: -2px;
  }
  @media (max-width: 670px) {
    [role='combobox'] {
      padding: 7px 9px;
      font-size: 12px;
    }
  }
  @media (max-width: 389px) {
    .suffix {
      display: none;
    }
  }
</style>
