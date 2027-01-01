<script lang="ts">
  import {
    Building2,
    ChevronDown,
    Check,
    CircleCheck,
    Download,
    Printer,
    SlidersHorizontal,
    X,
    FileText,
    Info,
    Eye,
    Copy,
  } from '@lucide/svelte'
  import { scenarios, steps, price, type Scenario } from './order'
  import Products from './Products.svelte'
  import illustration from './parcel.svg'

  import type { OrderView } from './client'
  let {
    view,
    load,
    offline,
    loading,
  }: {
    view: OrderView
    load: (scenario: Scenario) => void
    offline: boolean
    loading: boolean
  } = $props()
  let { scenario, data, number, invoice, payer, payment, demo } = $derived(view)
  let modal: HTMLDialogElement
  let copied = $state(false)
  const details = $derived([
    ['Плательщик', payer.name],
    ['ИНН', payer.inn],
    ['КПП', payer.kpp],
    ['Адрес', payer.address],
    ['Электронная почта', payer.email],
  ])
  async function copyDetails() {
    try {
      await navigator.clipboard.writeText(details.map((row) => row.join(': ')).join('\n'))
      copied = true
      setTimeout(() => (copied = false), 2000)
    } catch {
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
      <label class="demo">
        <SlidersHorizontal size={16} /> Демо<span>-сценарий</span><ChevronDown size={15} />
        <select
          aria-label="Демо-сценарий"
          value={scenario.id}
          onchange={(e) => load(scenarios[e.currentTarget.selectedIndex])}
        >
          {#each scenarios as state}
            <option value={state.id}>{state.title}</option>
          {/each}
        </select>
      </label>
    {/if}
    <button class="company" onclick={() => modal.showModal()} aria-label="Реквизиты покупателя">
      <span class="building"><Building2 size={19} /></span>
      <span>{payer.name}</span><ChevronDown size={16} />
    </button>
  </div>
</header>

<main class="wrap">
  <div class="heading">
    <h1>Заявка №{number}</h1>
    <button class="print" onclick={() => window.print()} aria-label="Распечатать заявку"
      ><Printer size={17} /> <span>Печать</span></button
    >
  </div>
  <button class="payer" onclick={() => modal.showModal()}>{payer.name}<span>Реквизиты</span></button>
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
          {#if demo}{scenario.message}
          {:else if scenario.id === 'received'}Заявка получена. Дождитесь подбора товаров.
          {:else if scenario.id === 'selection'}Сверьте подобранные позиции. Остальные товары ещё в работе.
          {:else if scenario.id === 'offer'}Проверьте состав предложения и скачайте счёт.
          {:else if scenario.id === 'paid'}Оплата получена. Дождитесь отгрузки заказа.
          {:else}При получении сверьте товары с накладной.{/if}
        </p>
      </div>
      <ol>
        {#each steps as label, i}
          <li
            class={{ done: i < scenario.step || scenario.id === 'shipped', active: i === scenario.step }}
            aria-current={i === scenario.step ? 'step' : undefined}
          >
            <div class="track">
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
        <h2>Сумма по заявке</h2>
        {#if payment}
          <span class={['badge', { paid: payment === 'paid' }]}>
            {payment === 'paid' ? 'Оплачено' : 'Не оплачено'}
          </span>
        {/if}
      </div>
      {#if data.total !== null}
        <strong class="total">{price(data.total)}</strong>
        <p>
          За {data.count} из {data.items.length} позиций. {scenario.step === 1
            ? 'Сумма может измениться после подбора.'
            : 'В счёт включены только подобранные товары.'}
        </p>
      {:else}
        <strong class="total small">Уточняем цены</strong>
        <p>Когда поставщики подтвердят цены, здесь появятся сумма и счёт.</p>
      {/if}
      {#if invoice}
        <div class="actions">
          <a
            class="primary"
            href={invoice}
            download={demo ? 'invoice-demo.pdf' : 'invoice-' + number + '.pdf'}
            ><Download size={18} />Скачать счёт <span>PDF</span></a
          >
          <a
            class="view"
            aria-label="Открыть счёт в новой вкладке"
            title="Посмотреть счёт"
            href={invoice}
            target="_blank"
            rel="noopener"><Eye size={19} /></a
          >
        </div>
      {:else}
        <button disabled class="primary"><FileText size={18} /> Счёт ещё не готов</button>
      {/if}
    </section>
  </div>
  {#key scenario.id}
    <Products {data} {scenario} {demo} />
  {/key}
  {#if demo}<footer>
      <Info size={16} /> Учебная заявка. Все реквизиты вымышлены, счёт не предназначен для оплаты.
    </footer>{/if}
</main>

<dialog bind:this={modal} aria-labelledby="details-title">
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
  <p>{payer.note}</p>
  <button class="primary" onclick={copyDetails}>
    {#if copied}<CircleCheck size={18} /> Скопировано{:else}<Copy size={18} /> Скопировать реквизиты{/if}
  </button>
</dialog>
