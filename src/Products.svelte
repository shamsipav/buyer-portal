<script lang="ts">
  import { CornerDownRight, Search, X, Clock3, PackageOpen, PackageSearch } from '@lucide/svelte'
  import { price, productName, filterItems, type Scenario, type Filter, type snapshot } from './order'
  import Product from './Product.svelte'
  let { data, scenario, demo }: { data: ReturnType<typeof snapshot>; scenario: Scenario; demo: boolean } =
    $props()
  let productSection: HTMLElement
  export function showPending() {
    query = ''
    filter = 'pending'
    productSection.querySelector<HTMLButtonElement>('[data-filter="pending"]')?.focus({ preventScroll: true })
    productSection.scrollIntoView({ block: 'start' })
  }
  let query = $state('')
  let filter = $state<Filter>('all')
  let search: HTMLInputElement
  let printing = $state(false)
  const visible = $derived(printing ? data.items : filterItems(data.items, filter, query))
  const pending = $derived(data.items.filter((item) => item.status === 'pending').length)
  const unavailable = $derived(data.other - pending)
  const filters = $derived([
    { id: 'all', label: 'Все', count: data.items.length },
    { id: 'matched', label: 'Подобраны', count: data.count },
    { id: 'pending', label: 'Ждут подбора', count: pending },
    { id: 'unavailable', label: 'Нет в наличии', count: unavailable },
  ] as const)

  function clearSearch() {
    query = ''
    search.focus()
  }
  const shipped = $derived(scenario.id === 'shipped')
  const shippingLabel = $derived(shipped ? 'Отгрузка' : 'Отгрузка после оплаты')
</script>

<svelte:window onbeforeprint={() => (printing = true)} onafterprint={() => (printing = false)} />
<section bind:this={productSection} class="products card" aria-label="Состав заявки">
  <div class="toolbar">
    <h2>Товары</h2>
    <div class="filters" role="group" aria-label="Фильтр по подбору">
      {#each filters as f}
        {#if f.count || f.id === 'all'}
          <button data-filter={f.id} aria-pressed={filter === f.id} onclick={() => (filter = f.id)}
            >{f.label}<span>{f.count}</span></button
          >
        {/if}
      {/each}
    </div>
    <div class="search">
      <Search size={17} />
      <input
        aria-label="Поиск по товарам"
        placeholder="Название или артикул"
        maxlength="128"
        enterkeyhint="search"
        autocomplete="off"
        bind:this={search}
        bind:value={query}
        onkeydown={(e) => {
          if (e.key === 'Escape' && !e.isComposing) clearSearch()
        }}
      />
      {#if query}<button aria-label="Очистить поиск" onclick={clearSearch}><X size={16} /></button>{/if}
    </div>
  </div>
  <table>
    <thead
      ><tr>
        <th scope="col">Ваша заявка <span>/</span> Предложение поставщика</th>
        <th scope="col">Кол-во</th><th scope="col">Цена за ед.</th><th scope="col">Сумма</th><th scope="col"
          >{shippingLabel}</th
        >
      </tr></thead
    >
    <tbody>
      {#each visible as item (item.id)}
        <tr class={{ missing: item.status !== 'matched' }}>
          <td class="product-cell">
            <div class="description">
              {#if demo}<Product id={item.id} />{:else}<PackageOpen size={24} />{/if}
              <div>
                <strong>{productName(item.clientName)}</strong>
                <div class="supplier">
                  {#if item.supplierName}
                    <CornerDownRight size={15} />
                    <span
                      ><span class="supplier-label">Предложение</span>{productName(item.supplierName)}
                      {#if query.trim() && item.supplierSku}<span class="sku">
                          · {item.supplierSku}</span
                        >{/if}
                    </span>
                  {:else}
                    <span class="waiting"
                      >{#if item.status === 'pending'}<Clock3 size={14} />Ожидает подбора{:else}<PackageOpen
                          size={14}
                        />Нет в наличии{/if}</span
                    >
                  {/if}
                </div>
              </div>
            </div>
          </td>
          <td><span class="mobile">Кол-во</span>{item.quantity} {item.unit}</td>
          {#if item.unitPriceKopecks !== null && item.lineTotalKopecks !== null}
            <td><span class="mobile">Цена за ед.</span>{price(item.unitPriceKopecks)}</td>
            <td><span class="mobile">Сумма</span><strong>{price(item.lineTotalKopecks)}</strong></td>
            <td class="shipping">
              <span class="mobile">{shippingLabel}</span>
              {#if shipped}
                <span class="sent">Отгружено</span>
              {:else}
                <span
                  >{item.shippingEta?.replace(' после оплаты', '').replace(/(\d)-(\d)/, '$1–$2') ??
                    'Уточняется'}</span
                >
              {/if}
            </td>
          {:else}
            <td colspan="3" class="unknown"
              >{item.status === 'pending' ? 'Цена и срок пока неизвестны' : 'Не включено в счёт'}</td
            >
          {/if}
        </tr>
      {/each}
    </tbody>
  </table>
  {#if !visible.length}
    <div class="empty" role="status">
      <PackageSearch size={32} />
      <strong>Товары не найдены</strong>
      <button
        onclick={() => {
          filter = 'all'
          clearSearch()
        }}>Показать все товары</button
      >
    </div>
  {/if}
  <div class="table-end">
    <span aria-live="polite">Показано {visible.length} из {data.items.length}</span>
    {#if data.total !== null && visible.length === data.items.length}<strong
        >Итого по заявке &nbsp; {price(data.total)}</strong
      >{/if}
  </div>
</section>
