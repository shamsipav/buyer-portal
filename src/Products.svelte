<script lang="ts">
  import { CornerDownRight, Search, X, Clock3, PackageOpen, PackageSearch } from '@lucide/svelte'
  import { price, filterItems, type Scenario, type Filter, type snapshot } from './order'
  import Product from './Product.svelte'
  let { data, scenario, demo }: { data: ReturnType<typeof snapshot>; scenario: Scenario; demo: boolean } =
    $props()
  let query = $state('')
  let filter = $state<Filter>('all')
  const visible = $derived(filterItems(data.items, filter, query))
  const otherTitle = $derived(scenario.step < 2 ? 'Ждут подбора' : 'Нет в наличии')
  const filters = $derived([
    { id: 'all', label: 'Все', count: data.items.length },
    { id: 'matched', label: 'Подобраны', count: data.count },
    { id: 'other', label: otherTitle, count: data.other },
  ] as const)
</script>

<section class="products card" aria-label="Состав заявки">
  <div class="toolbar">
    <h2>Товары</h2>
    <div class="filters" role="group" aria-label="Фильтр по подбору">
      {#each filters as f}
        <button aria-pressed={filter === f.id} onclick={() => (filter = f.id)}
          >{f.label}<span>{f.count}</span></button
        >
      {/each}
    </div>
    <div class="search">
      <Search size={17} />
      <input aria-label="Поиск по товарам" placeholder="Название или артикул" bind:value={query} />
      {#if query}<button aria-label="Очистить поиск" onclick={() => (query = '')}><X size={16} /></button
        >{/if}
    </div>
  </div>
  <table>
    <thead
      ><tr>
        <th>Ваша заявка <span>/</span> Предложение поставщика</th>
        <th>Кол-во</th><th>Цена за ед.</th><th>Сумма</th><th>Отгрузка после оплаты</th>
      </tr></thead
    >
    <tbody>
      {#each visible as item (item.id)}
        <tr class={{ missing: item.status !== 'matched' }}>
          <td class="product-cell">
            <div class="description">
              {#if demo}<Product id={item.id} />{:else}<PackageOpen size={24} />{/if}
              <div>
                <strong>{item.clientName}</strong>
                <div class="supplier">
                  {#if item.supplierName}
                    <CornerDownRight size={15} />
                    <span><span class="sr">Предложение поставщика: </span>{item.supplierName}</span>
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
            <td class="shipping"
              ><span class="mobile">Отгрузка после оплаты</span>{item.shippingEta
                ?.replace(' после оплаты', '')
                .replace('-', '–') ?? 'Уточняется'}</td
            >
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
      <strong>{!data.count && filter === 'matched' ? 'Подбор ещё не начался' : 'Товары не найдены'}</strong>
      <button
        onclick={() => {
          filter = 'all'
          query = ''
        }}>Показать все товары</button
      >
    </div>
  {/if}
  <div class="table-end">
    <span aria-live="polite">Показано {visible.length} из {data.items.length}</span>
    {#if data.total !== null}<strong>Итого по заявке &nbsp; {price(data.total)}</strong>{/if}
  </div>
</section>
