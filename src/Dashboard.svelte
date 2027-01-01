<script lang="ts">
  import {
    Building2,
    ChevronDown,
    Check,
    CircleCheck,
    Printer,
    X,
    FileText,
    Info,
    Copy,
  } from '@lucide/svelte'
  import { steps, price, type Scenario } from './order'
  import ScenarioPicker from './ScenarioPicker.svelte'
  import Products from './Products.svelte'
  import illustration from './parcel.svg'

  import Invoice from './Invoice.svelte'
  import type { OrderView, Access } from './client'
  let {
    view,
    access,
    load,
    offline,
    loading,
  }: {
    view: OrderView
    access: Access
    load: (scenario: Scenario) => void
    offline: boolean
    loading: boolean
  } = $props()
  let { scenario, data, number, invoice, payer, payment, demo } = $derived(view)
  let products = $state<Products>()
  const waiting = $derived(data.items.filter((item) => item.status === 'pending'))
  let modal: HTMLDialogElement
  let copied = $state(false)
  let manualCopy = $state(false)
  let copyTimer: ReturnType<typeof setTimeout>
  function resetCopy() {
    clearTimeout(copyTimer)
    copied = manualCopy = false
  }
  const details = $derived([
    ['Плательщик', payer.name],
    ['ИНН', payer.inn],
    ['КПП', payer.kpp],
    ['Адрес', payer.address],
    ['Электронная почта', payer.email],
  ])
  async function copyDetails() {
    resetCopy()
    try {
      await navigator.clipboard.writeText(details.map((row) => row.join(': ')).join('\n'))
      copied = true
      copyTimer = setTimeout(resetCopy, 2200)
    } catch {
      manualCopy = true
      const range = document.createRange()
      range.selectNodeContents(modal.querySelector('dl')!)
      window.getSelection()?.removeAllRanges()
      window.getSelection()?.addRange(range)
    }
  }
</script>

<svelte:head><title>Заявка №{number} · Снабли</title></svelte:head>
<header>
  <div class="wrap bar">
    <div class="brand"><img src="./mark.svg" alt="" width="34" height="34" />Снабли</div>
    <span class="subtitle">Кабинет покупателя</span>
    {#if demo}
      <ScenarioPicker {scenario} onselect={load} />
    {/if}
    <button
      class="company"
      onclick={() => modal.showModal()}
      aria-label={payer.name + ' — реквизиты покупателя'}
      aria-haspopup="dialog"
    >
      <span class="building"><Building2 size={19} /></span>
      <span class="company-details">
        <span class="company-name">{payer.name}</span>
        <span class="details-link">Реквизиты <ChevronDown size={14} /></span>
      </span>
    </button>
  </div>
</header>

<main class="wrap">
  <div class="heading">
    <h1>Заявка №{number}</h1>
    <button
      class="print"
      onclick={() => window.print()}
      aria-label="Печать всей заявки"
      title="Печать всей заявки"><Printer size={17} /> <span>Печать</span></button
    >
  </div>
  <button class="payer" aria-haspopup="dialog" onclick={() => modal.showModal()}
    >{payer.name}<span>Реквизиты</span></button
  >
  {#if offline}
    <p class="offline" role="status">
      Нет связи с сервером. Показываем сохранённый учебный пример.
      <button onclick={() => load(scenario)} disabled={loading}>Обновить</button>
    </p>
  {/if}
  <div class="summary" aria-live="polite" aria-busy={loading}>
    <section class="progress card">
      <img class="parcel" src={illustration} alt="" />
      <div class="progress-text">
        <span class="eyebrow">Статус заявки</span>
        <h2>{scenario.title}</h2>
        <p>
          {#if demo && scenario.id === 'selection' && waiting.length === 1}
            Уточняем цену и срок отгрузки по позиции
            <button
              class="pending-link"
              onclick={() => products?.showPending()}
              aria-label={'Показать позицию ' + waiting[0].clientName}>{waiting[0].clientName}</button
            >. Дождитесь итогового предложения.
          {:else if demo}{scenario.message}
          {:else if scenario.id === 'received'}Заявка получена. Дождитесь подбора товаров.
          {:else if scenario.id === 'selection'}Сверьте подобранные позиции. Остальные товары ещё в работе.
          {:else if scenario.id === 'offer'}Проверьте состав предложения и скачайте счёт.
          {:else if scenario.id === 'paid'}Оплата получена. Дождитесь отгрузки заказа.
          {:else}При получении сверьте товары с накладной.{/if}
          {#if scenario.id === 'offer'}После подтверждения оплаты начнём сборку заказа.{/if}
        </p>
      </div>
      <ol aria-label="Этапы заявки">
        {#each steps as label, i}
          <li
            class={{ done: i < scenario.step || scenario.id === 'shipped', active: i === scenario.step }}
            aria-current={i === scenario.step ? 'step' : undefined}
          >
            <div class="track" aria-hidden="true">
              <span class="node">
                {#if i < scenario.step || scenario.id === 'shipped'}
                  <Check size={14} strokeWidth={3} />
                {:else if i === scenario.step}
                  <span></span>
                {:else}{i + 1}{/if}
              </span>
            </div>
            {label}
          </li>
        {/each}
      </ol>
    </section>
    <section class="bill card">
      <div class="bill-top">
        <h2>{scenario.id === 'selection' && data.count ? 'Сумма на сегодня' : 'Сумма по заявке'}</h2>
        {#if payment}
          <span class={['badge', { paid: payment === 'paid' }]}>
            {payment === 'paid' ? 'Оплачено' : 'Не оплачено'}
          </span>
        {/if}
      </div>
      {#if data.total !== null}
        <strong class="total">{price(data.total)}</strong>
        <p>
          {#if scenario.id === 'selection'}
            В расчёте {data.count} из {data.items.length} позиций. Итог может измениться.
          {:else if demo}
            Исходный PDF отражает статус подбора и оплаты на дату выставления счёта.
          {:else}
            В счёте {data.count} из {data.items.length} позиций.
          {/if}
        </p>
      {:else}
        <strong class="total small">Уточняем цены</strong>
        <p>Когда поставщики подтвердят цены, здесь появятся сумма и счёт.</p>
      {/if}
      {#if invoice}
        <Invoice {invoice} {access} />
      {:else}
        <button disabled class="primary"><FileText size={18} /> Счёт ещё не готов</button>
      {/if}
    </section>
  </div>
  {#key scenario.id}
    <Products bind:this={products} {data} {scenario} {demo} />
  {/key}
  {#if demo}<footer>
      <Info size={16} /> Учебная заявка. Все реквизиты вымышлены, счёт не предназначен для оплаты.
    </footer>{/if}
</main>

<dialog bind:this={modal} onclose={resetCopy} aria-labelledby="details-title">
  <div class="dialog-title">
    <h2 id="details-title">Реквизиты покупателя</h2>
    <button aria-label="Закрыть" onclick={() => modal.close()}><X size={20} /></button>
  </div>
  <dl>
    {#each details as [name, value]}
      <dt>{name}</dt>
      <dd>{value}</dd>
    {/each}
  </dl>
  {#if payer.note}<p>{payer.note}</p>{/if}
  {#if manualCopy}<p role="status">Реквизиты выделены. Скопируйте их вручную.</p>{/if}
  <button class="primary" aria-live="polite" onclick={copyDetails}>
    {#if copied}<CircleCheck size={18} /> Скопировано{:else}<Copy size={18} /> Скопировать реквизиты{/if}
  </button>
</dialog>
