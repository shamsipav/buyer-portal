<script lang="ts">
  import { onDestroy } from 'svelte'
  import { scenarios, type Scenario } from './order'
  import { isPrivate, localView, readOrder, release, withApi, type OrderView } from './client'
  import Dashboard from './Dashboard.svelte'

  let view = $state.raw<OrderView | null>(isPrivate ? null : localView(scenarios[1]))
  let offline = $state(false)
  let loading = $state(false)
  let request: AbortController | undefined

  async function load(scenario: Scenario) {
    request?.abort()
    release(view)
    if (!isPrivate) view = localView(scenario)
    if (!withApi) return
    const controller = new AbortController()
    request = controller
    loading = true
    try {
      const next = await readOrder(scenario, controller.signal)
      if (controller.signal.aborted) return release(next)
      view = next
      offline = false
    } catch {
      if (!controller.signal.aborted) offline = true
    } finally {
      if (!controller.signal.aborted) loading = false
    }
  }

  load(scenarios[1])
  onDestroy(() => {
    request?.abort()
    release(view)
  })
</script>

{#if view}
  <Dashboard {view} {load} {offline} {loading} />
{:else}
  <section class="gate card" aria-live="polite">
    {#if loading}
      <h1>Загружаем заявку…</h1>
    {:else}
      <h1>Заявка недоступна</h1>
      <p>Проверьте персональную ссылку или повторите попытку позже.</p>
      <button class="primary" onclick={() => load(scenarios[1])}>Повторить</button>
    {/if}
  </section>
{/if}
