<script lang="ts">
  import { Download, Eye, RefreshCw } from '@lucide/svelte'
  import type { Access } from './client'
  let { invoice, access }: { invoice: string; access: Access } = $props()
  let file = $state<string | null>(null)
  let failed = $state(false)
  let attempt = $state(0)

  // A private document requires a bearer header. Fetch it independently of the order.
  $effect(() => {
    if (!access) return
    const controller = new AbortController()
    const { token } = access
    let url: string | undefined
    failed = false
    async function fetchInvoice(path: string) {
      try {
        const response = await fetch(path, {
          headers: { Authorization: 'Bearer ' + token },
          cache: attempt ? 'reload' : 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        })
        if (!response.ok || !response.headers.get('content-type')?.startsWith('application/pdf'))
          throw Error()
        const pdf = await response.blob()
        if ((await pdf.slice(0, 5).text()) !== '%PDF-') throw Error()
        if (controller.signal.aborted) return
        url = URL.createObjectURL(pdf)
        file = url
      } catch {
        if (!controller.signal.aborted) failed = true
      }
    }
    fetchInvoice(invoice)
    return () => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
      file = null
    }
  })
  let href = $derived(access ? file : invoice)
</script>

{#if failed}
  <div class="invoice-error" role="status">
    Не удалось загрузить счёт.
    <button onclick={() => attempt++}><RefreshCw size={15} />Повторить</button>
  </div>
{:else if href}
  <div class="actions">
    <a class="primary" {href} download={access ? 'invoice-' + access.number + '.pdf' : 'invoice-demo.pdf'}
      ><Download size={18} />Скачать счёт <span>PDF</span></a
    >
    <a
      class="view"
      aria-label="Открыть счёт в новой вкладке"
      title="Посмотреть счёт"
      {href}
      target="_blank"
      rel="noopener"><Eye size={19} /></a
    >
  </div>
{:else}
  <button disabled class="primary">Загружаем счёт…</button>
{/if}
