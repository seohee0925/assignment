import {
  offerOf,
  comparedInOrder,
  storedIds,
  storedSelections,
  pageState,
  sourceLink,
  escapeHtml,
  comparisonPrice,
  filterItems,
} from './catalog.js';
import { sources } from './sources.js';

const $ = (selector) => document.querySelector(selector);
const html = escapeHtml;
const categories = ['전체', '보톡스', '레이저·토닝', '제모', '리프팅', '피부관리'];
const money = (value) => Number(value).toLocaleString('ko-KR');
const date = (value) =>
  new Date(value).toLocaleString('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Seoul',
    hour12: false,
  });
const vat = (value) =>
  value === 'included' ? '부가세 포함' : value === 'excluded' ? '부가세 별도' : '부가세 확인 필요';
const priceNote = (item) => item.vat === 'excluded' ? '부가세 포함 환산' : vat(item.vat);
const bookmark =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z"/></svg>';
const modal = $('#modal');
let catalog = null;
let items = [];
let loading = true;
let failed = false;
let page = 1;
let sort = 'default';
let modalView = null;
let toastTimer;
let filterOverflow = '';

function readStorage(key, session = false) {
  try {
    return JSON.parse((session ? sessionStorage : localStorage).getItem(key));
  } catch {
    return null;
  }
}
function writeStorage(key, value, session = false) {
  try {
    (session ? sessionStorage : localStorage).setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
let saved = storedIds(readStorage('sisulcheck:saved'));
let comparedIds = storedIds(readStorage('sisulcheck:compare', true)).slice(0, 3);
let selections = storedSelections(readStorage('sisulcheck:options', true));

function readFilters() {
  const params = new URLSearchParams(location.search);
  return {
    query: params.get('q') || '',
    category: categories.includes(params.get('category')) ? params.get('category') : '전체',
    region: params.get('region') || '전체',
    budget: ['10000', '30000', '50000', '100000'].includes(params.get('max'))
      ? params.get('max')
      : '',
    saved: params.get('saved') === '1',
    source: sources.some((source) => source.id === params.get('source')) ? params.get('source') : '전체',
    confirmed: params.get('vat') === 'known',
  };
}
let filters = readFilters();

function setFilters(change) {
  filters = { ...filters, ...change };
  page = 1;
  const params = new URLSearchParams();
  if (filters.query) params.set('q', filters.query);
  if (filters.category !== '전체') params.set('category', filters.category);
  if (filters.region !== '전체') params.set('region', filters.region);
  if (filters.budget) params.set('max', filters.budget);
  if (filters.saved) params.set('saved', '1');
  if (filters.source !== '전체') params.set('source', filters.source);
  if (filters.confirmed) params.set('vat', 'known');
  history.replaceState(null, '', location.pathname + (params.size ? '?' + params.toString() : ''));
  render();
}

function results() {
  return filterItems(items, filters, selections, sort).filter((item) => !filters.saved || saved.includes(item.id));
}

function optionSelect(item) {
  const selected = offerOf(item, selections[item.id]).selected ? selections[item.id] : null;
  return `<div class="select-field option-select"><select data-option="${html(item.id)}" aria-label="${html(item.clinic + ' ' + item.title)} 비교 옵션">
    <option value="" ${selected === null ? 'selected' : ''}>상품 대표 가격 · ${money(item.price)}원</option>
    ${item.options.map((option, index) => `<option value="${index}" ${selected === index ? 'selected' : ''}>${html(option.name)} · ${money(option.price)}원</option>`).join('')}
  </select><span class="select-chevron" aria-hidden="true">⌄</span></div>`;
}

function sourceButton(item, label = '원문') {
  return `<a href="${html(sourceLink(item.sourceUrl))}" target="_blank" rel="noopener noreferrer" aria-label="${html(item.source + '에서 ' + item.clinic + ' ' + item.title + ' 원문 보기 (새 탭)')}">${label}<span class="sr-only"> (새 탭)</span></a>`;
}

function treatmentRow(item) {
  const offer = offerOf(item, selections[item.id]);
  const comparing = comparedIds.includes(item.id);
  const isSaved = saved.includes(item.id);
  return `<li class="treatment-row ${comparing ? 'in-comparison' : ''}">
    <div class="treatment-info">
      <div class="clinic-line"><span class="source-label">${html(item.source)}</span><span>${html(item.clinic)}</span><span>${html(item.region + ' ' + item.district)}</span></div>
      <button class="treatment-title" data-action="detail" data-id="${html(item.id)}">${html(item.title)}</button>
      <div class="row-tags"><span>${html(item.category)}</span>${item.firstVisit ? '<span>첫 방문 조건 확인</span>' : ''}</div>
      <button class="row-option" data-action="detail" data-id="${html(item.id)}">${offer.selected ? `<span class="selected-option">${html(offer.name)}</span><span>옵션 변경</span>` : item.options.length ? `공개 옵션 ${item.options.length}개 살펴보기` : '가격 조건·원문 확인'}</button>
    </div>
    <div class="treatment-price"><span>${offer.selected ? '선택한 옵션' : item.priceLabel || '상품 대표 가격'}</span><strong>${money(comparisonPrice(item, selections[item.id]))}<small>원</small></strong><span class="${item.vat === 'unknown' ? 'unconfirmed' : ''}">${priceNote(item)}</span>${item.vat === 'excluded' ? `<span class="original-price">원문 ${money(offer.price)}원 · 부가세 별도</span>` : ''}</div>
    <div class="row-bottom"><label class="row-check"><input type="checkbox" data-compare="${html(item.id)}" ${comparing ? 'checked' : ''} aria-label="${html(item.clinic + ' ' + item.title)} 비교 선택"><span>${comparing ? '비교 선택됨' : '비교에 담기'}</span></label>
    <div class="row-utilities"><button class="save-button ${isSaved ? 'saved' : ''}" data-action="save" data-id="${html(item.id)}" aria-pressed="${isSaved}" aria-label="${html(item.clinic + ' ' + item.title)} ${isSaved ? '저장 해제' : '저장'}">${bookmark}<span>${isSaved ? '저장됨' : '저장'}</span></button>${sourceButton(item, '원문 보기')}</div></div>
  </li>`;
}

function render() {
  const active = document.activeElement;
  const focusData = active?.dataset;
  const focusInModal = modal.contains(active);
  const focusValue = active?.value;
  const list = results();
  const pagination = pageState(list.length, page, 8);
  page = pagination.current;
  $('#search-input').value = filters.query;
  $('#saved-count').textContent = saved.length;
  $('#saved-tab').classList.toggle('active', filters.saved);
  $('#all-tab').classList.toggle('active', !filters.saved);
  $('#saved-filter').checked = filters.saved;
  $('#vat-filter').checked = filters.confirmed;
  $('#compare-count').textContent = comparedIds.length;
  $('#results-title').innerHTML =
    `${html(filters.saved ? '저장한 시술' : filters.category === '전체' ? '전체 시술' : filters.category)} <b>${list.length}</b>`;
  $('#apply-filters').textContent = `결과 ${list.length}개 보기`;
  $('#catalog-summary').textContent = catalog ? `${catalog.sourceCount}개 출처 · ${items.length}개 시술의 가격과 조건` : '여러 곳에 흩어진 피부 시술 가격';
  $('#source-filter').innerHTML = '<option value="전체">전체 출처</option>' + (catalog?.sources || []).map((source) => `<option value="${source.id}" ${source.id === filters.source ? 'selected' : ''}>${html(source.name)} (${source.itemCount})</option>`).join('');
  $('#source-summary').innerHTML = `<button data-action="source" data-value="전체" aria-pressed="${filters.source === '전체'}">전체 <span>${items.length}</span></button>` + (catalog?.sources || []).map((source) => `<button data-action="source" data-value="${source.id}" aria-pressed="${source.id === filters.source}">${html(source.name)} <span>${source.itemCount}</span></button>`).join('');
  $('#category-list').innerHTML = categories
    .map(
      (category) =>
        `<button data-action="category" data-value="${html(category)}" aria-pressed="${filters.category === category}" class="${filters.category === category ? 'active' : ''}">${category}<span>${category === '전체' ? items.length : items.filter((item) => item.category === category).length}</span></button>`,
    )
    .join('');
  const regions = [...new Set(items.map((item) => item.region))].sort();
  if (filters.region !== '전체' && !regions.includes(filters.region)) regions.push(filters.region);
  $('#region-filter').innerHTML =
    '<option value="전체">전체 지역</option>' +
    regions
      .map(
        (region) =>
          `<option ${filters.region === region ? 'selected' : ''}>${html(region)}</option>`,
      )
      .join('');
  document.querySelectorAll('[name="budget"]').forEach((input) => {
    input.value = filters.budget;
  });
  const chips = [
    ['query', filters.query ? '검색: ' + filters.query : ''],
    ['category', filters.category === '전체' ? '' : filters.category],
    ['region', filters.region === '전체' ? '' : filters.region],
    ['budget', filters.budget ? money(filters.budget) + '원 이하' : ''],
    ['saved', filters.saved ? '저장한 시술' : ''],
    ['source', filters.source === '전체' ? '' : sources.find((source) => source.id === filters.source)?.name],
    ['confirmed', filters.confirmed ? '부가세 확인된 상품' : ''],
  ].filter(([, value]) => value);
  $('#filter-chips').innerHTML =
    chips
      .map(
        ([key, value]) =>
          `<button data-action="remove-filter" data-value="${key}">${html(value)} <span aria-hidden="true">×</span></button>`,
      )
      .join('') +
    (chips.length ? '<button class="reset-chip" data-action="reset">전체 해제</button>' : '');
  if (loading)
    $('#result-content').innerHTML =
      '<div class="loading-state" role="status">시술 정보를 불러오고 있습니다.</div>';
  else if (failed)
    $('#result-content').innerHTML =
      '<div class="empty-state" role="alert"><h3>정보를 불러오지 못했습니다.</h3><p>네트워크 연결을 확인하고 다시 시도해 주세요.</p><button class="button secondary" data-action="retry">다시 시도</button></div>';
  else if (!list.length)
    $('#result-content').innerHTML =
      '<div class="empty-state"><h3>조건에 맞는 시술이 없습니다.</h3><p>검색어나 지역·예산 조건을 바꿔보세요.</p><button class="button secondary" data-action="reset">전체 시술 보기</button></div>';
  else
    $('#result-content').innerHTML =
      '<ul class="treatment-list">' +
      list.slice(pagination.start, pagination.end).map(treatmentRow).join('') +
      '</ul>';
  $('#pagination').hidden = loading || failed || !list.length;
  $('#pagination').innerHTML =
    `<p>${pagination.start + 1}–${pagination.end} / ${list.length}개</p><nav aria-label="결과 페이지"><button data-action="page" data-value="${page - 1}" ${page === 1 ? 'disabled' : ''} aria-label="이전 페이지">‹</button>${Array.from({ length: pagination.pages }, (_, i) => `<button data-action="page" data-value="${i + 1}" class="${page === i + 1 ? 'active' : ''}" ${page === i + 1 ? 'aria-current="page"' : ''}>${i + 1}</button>`).join('')}<button data-action="page" data-value="${page + 1}" ${page === pagination.pages ? 'disabled' : ''} aria-label="다음 페이지">›</button></nav>`;
  $('#collection-info').textContent = catalog
    ? `${date(catalog.generatedAt)} 갱신 · ${catalog.sourceCount}개 출처의 공개 상품 ${items.length}개 · 개별 수집 시점은 상세에서 확인`
    : '수집 정보 확인 중';
  const compared = comparedInOrder(items, comparedIds);
  $('#comparison-bar').hidden = !compared.length;
  $('#comparison-bar').innerHTML =
    `<div class="comparison-bar-inner"><b>비교 선택 <span>${compared.length}/3</span></b><div class="comparison-picks">${compared.map((item) => `<button data-action="uncompare" data-id="${html(item.id)}">${html(item.clinic)} <span aria-hidden="true">×</span></button>`).join('')}</div><button class="clear-comparison" data-action="clear-compare">비우기</button><button class="button primary" data-action="compare">비교하기</button></div>`;
  if (modal.open) renderModal();
  // 목록을 다시 그린 뒤에도 선택 중이던 컨트롤의 키보드 위치를 유지합니다.
  if (active && !active.isConnected && focusData) {
    const scope = focusInModal ? modal : document;
    const replacement = [...scope.querySelectorAll('[data-option],[data-compare],[data-action]')].find(element => {
      if (focusData.option) return element.dataset.option === focusData.option && element.tagName === active.tagName && (active.type !== 'radio' || element.value === focusValue);
      if (focusData.compare) return element.dataset.compare === focusData.compare;
      return element.dataset.action === focusData.action && element.dataset.id === focusData.id && element.dataset.value === focusData.value;
    });
    replacement?.focus({preventScroll:true});
  }
}

function changeOption(id, index) {
  selections[id] = index;
  writeStorage('sisulcheck:options', selections, true);
  render();
}
function toggleCompare(id) {
  if (comparedIds.includes(id)) comparedIds = comparedIds.filter((value) => value !== id);
  else if (comparedIds.length < 3) comparedIds.push(id);
  else {
    notify('최대 3개까지 비교할 수 있습니다. 먼저 하나를 해제해 주세요.');
    return;
  }
  writeStorage('sisulcheck:compare', comparedIds, true);
  render();
}
function toggleSave(id) {
  saved = saved.includes(id) ? saved.filter((value) => value !== id) : [...saved, id];
  if (!writeStorage('sisulcheck:saved', saved)) notify('저장은 이번 방문에만 유지됩니다.');
  render();
}
function notify(message) {
  clearTimeout(toastTimer);
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  toastTimer = setTimeout(() => {
    $('#toast').hidden = true;
  }, 3500);
}

function openModal(view) {
  modalView = view;
  renderModal();
  if (!modal.open) modal.showModal();
  document.body.classList.add('dialog-open');
}
function renderModal() {
  modal.classList.toggle('modal-wide', modalView === 'compare');
  $('#modal-title').textContent =
    modalView === 'compare'
      ? '선택한 시술 비교'
      : modalView === 'guide'
        ? '가격과 수집 정보'
        : '시술 옵션 확인';
  if (modalView === 'guide') $('#modal-body').innerHTML = guide();
  else if (modalView === 'compare') $('#modal-body').innerHTML = comparison();
  else {
    const item = items.find((item) => item.id === modalView);
    $('#modal-body').innerHTML = item
      ? detail(item)
      : '<div class="empty-state">상품 정보를 찾을 수 없습니다.</div>';
  }
}
function comparison() {
  const selected = comparedInOrder(items, comparedIds);
  if (!selected.length)
    return '<div class="empty-state"><h3>비교할 시술을 선택해 주세요.</h3><p>목록의 체크박스로 최대 3개를 담을 수 있습니다.</p></div>';
  const row = (label, content) =>
    `<tr><th scope="row">${label}</th>${selected.map((item) => `<td>${content(item, offerOf(item, selections[item.id]))}</td>`).join('')}</tr>`;
  return `<div class="comparison-content"><div class="plain-notice">제품·부위·용량·횟수를 맞춰 확인하세요. 같은 시술명이어도 동일한 옵션은 아닐 수 있습니다.</div>
    <div class="comparison-scroll"><table class="comparison-table"><thead><tr><th scope="col">비교 항목</th>${selected.map((item) => `<th scope="col"><button class="remove-item icon-button" data-action="uncompare" data-id="${html(item.id)}" aria-label="${html(item.clinic)} 비교 해제">×</button><span>${html(item.clinic)}</span><h3>${html(item.title)}</h3></th>`).join('')}</tr></thead><tbody>
    ${row('비교할 옵션', (item) => optionSelect(item))}
    ${row('비교 금액', (item) => `<strong class="comparison-price">${money(comparisonPrice(item, selections[item.id]))}원</strong><p class="cell-note">${priceNote(item)}</p>`)}
    ${row('원문 표시 가격', (item, offer) => `${money(offer.price)}원<p class="cell-note">${vat(item.vat)}</p>`)}
    ${row('용량·횟수', (item, offer) => html(offer.units.join(' · ') || '선택한 옵션·원문에서 확인'))}
    ${row('조건부 혜택가', (item, offer) => (offer.benefitPrice === null ? '옵션·원문에서 확인' : money(offer.benefitPrice) + '원<p class="cell-note">쿠폰·포인트 등 적용 조건 확인</p>'))}
    ${row('방문 위치', (item) => html(item.address || '원문에서 확인'))}
    ${row('확인할 조건', (item) => html(item.checks.join(' / ') || '추가 비용·적용 대상 문의'))}
    ${row('수집 시점', (item) => date(item.crawledAt))}
    ${row('상품 원문', (item) => sourceButton(item, html(item.source) + '에서 확인'))}
    </tbody></table></div><div class="comparison-footer"><p>최종 금액과 예약 가능 여부는 병원에 확인하세요.</p><button class="button secondary" data-action="download">상담 질문 내려받기</button></div></div>`;
}
function detail(item) {
  const offer = offerOf(item, selections[item.id]);
  const chosen = offerOf(item, selections[item.id]).selected ? selections[item.id] : null;
  const options = [
    { name: '상품 대표 가격', price: item.price, benefitPrice: null },
    ...item.options,
  ];
  return `<div class="detail-content"><p class="detail-category">${html(item.category)} / ${html(item.source)}</p><h3>${html(item.title)}</h3><p class="detail-clinic">${html(item.clinic)}<br>${html(item.address)}</p>
    <div class="detail-summary"><span>비교에 사용하는 금액</span><strong>${money(comparisonPrice(item, selections[item.id]))}원</strong><span>${priceNote(item)}</span></div>
    <p class="detail-base-price">원문 표시 가격 ${money(offer.price)}원 · ${vat(item.vat)}${item.validUntil ? ` · ${html(item.validUntil)}까지` : ''}</p>
    ${item.options.length ? `
    <div class="option-heading"><h4>비교할 옵션 선택</h4><span>공개 ${item.options.length}개 / 전체 ${item.optionCount}개</span></div>
    <div class="detail-options" role="radiogroup" aria-label="비교할 시술 옵션">${options.map((option, i) => `<label class="detail-option ${chosen === i - 1 ? 'active' : ''}"><input type="radio" name="detail-option" data-option="${html(item.id)}" value="${i ? i - 1 : ''}" ${(i === 0 ? chosen === null : chosen === i - 1) ? 'checked' : ''}><span>${html(option.name)}${option.benefitPrice === null ? '' : `<span class="option-description">조건부 혜택가 ${money(option.benefitPrice)}원</span>`}</span><b>${money(option.price)}원</b></label>`).join('')}</div>
    <p class="detail-footnote">위 옵션은 원문 표시 금액입니다. 부가세 별도 금액은 비교할 때 10%를 더합니다. 혜택가는 쿠폰·포인트 적용 조건을 확인하세요.</p>` : '<p class="detail-footnote no-options">공개 페이지에서 옵션별 금액을 확인할 수 없어 대표 가격만 수집했습니다. 용량·횟수와 부가세는 원문에서 확인해 주세요.</p>'}
    <div class="detail-questions"><h4>상담 때 확인할 내용</h4><ul><li>원하는 제품·부위·용량·횟수에 해당하는 금액인가요?</li><li>진료비·마취비 등 추가 비용이 있나요?</li><li>첫 방문이나 쿠폰 적용 제한이 있나요?</li></ul><button class="text-button" data-action="download">상담 질문 내려받기</button></div>
    <p class="detail-collected">${date(item.crawledAt)} 수집 · 실시간 예약 정보가 아닙니다.</p>
    <div class="detail-actions"><button class="button secondary" data-action="uncompare" data-id="${html(item.id)}">${comparedIds.includes(item.id) ? '비교 선택됨' : '비교에 담기'}</button>${sourceButton(item, '원문에서 확인')}</div></div>`;
}
function guide() {
  return `<div class="guide-content"><section><h3>가격을 비교하는 기준</h3><p>선택한 옵션의 원문 표시 가격을 사용합니다. 부가세 별도로 명시된 금액에는 10%를 더해 비교하고, 부가세를 확인하지 못한 금액은 원문 그대로 표시합니다. 예산 필터와 정렬도 이 기준을 따릅니다.</p><p>쿠폰·포인트 등 조건부 혜택가는 비교 금액에 반영하지 않습니다. 옵션을 고르지 않으면 상품 대표 가격을 사용합니다.</p></section><section><h3>금액 옆의 조건도 보세요</h3><p>제품·장비·부위·용량·횟수가 다르면 같은 시술이 아닐 수 있습니다. 여러 옵션의 단위를 합치거나 단가를 임의로 환산하지 않습니다. 부가세 미확인 상품은 ‘부가세 확인된 상품만’ 필터로 제외할 수 있습니다.</p></section><section><h3>출처와 수집 시점</h3><ul class="source-guide">${(catalog?.sources || []).map((source) => `<li><b>${html(source.name)}</b><span>${html(source.kind)} · 상품 ${source.itemCount}개 / 공개 옵션 ${source.optionCount}개</span><span>${date(source.collectedAt)} 수집</span></li>`).join('')}</ul><p>공개 HTML을 수동 수집하며 실패한 출처는 마지막 정상 데이터를 유지합니다. 화면과 구조화 데이터의 가격이 다르거나 종료된 상품은 갱신 대상에서 제외합니다.</p><p>시장 전체 가격이나 병원의 품질을 평가하지 않습니다. 최종 비용과 예약 가능 여부는 원문과 병원에서 확인하세요.</p></section></div>`;
}
function downloadQuestions() {
  const selected =
    modalView !== 'compare'
      ? items.filter((item) => item.id === modalView)
      : comparedInOrder(items, comparedIds);
  const text = [
    '시술체크 / 상담 질문',
    '',
    ...selected.flatMap((item) => {
      const offer = offerOf(item, selections[item.id]);
      return [
        `${item.clinic} · ${item.title}`,
        `${offer.name} / 비교 금액 ${money(comparisonPrice(item, selections[item.id]))}원 (${priceNote(item)})`,
        `원문 ${money(offer.price)}원 / ${vat(item.vat)} / ${item.source}`,
        item.sourceUrl,
        '',
      ];
    }),
    '□ 내 상태에 적합한 시술인가요?',
    '□ 제품명·장비·부위·용량·횟수는 무엇인가요?',
    '□ 부가세·진료비·마취비를 포함한 총액은 얼마인가요?',
    '□ 첫 방문·쿠폰·포인트 조건이 있나요?',
    '□ 부작용과 사후관리 방법을 안내받았나요?',
  ].join('\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', text], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = '시술체크_상담질문.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  notify('상담 질문 파일을 내려받았습니다.');
}

function openFilters() {
  filterOverflow = document.body.style.overflow;
  $('#filters').classList.add('open');
  $('#filters').setAttribute('role', 'dialog');
  $('#filters').setAttribute('aria-modal', 'true');
  document.body.style.overflow = 'hidden';
  $('#filters').focus();
}
function closeFilters() {
  if (!$('#filters').classList.contains('open')) return;
  $('#filters').classList.remove('open');
  $('#filters').removeAttribute('role');
  $('#filters').removeAttribute('aria-modal');
  document.body.style.overflow = filterOverflow;
  $('#filter-trigger').focus();
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const { action, id, value } = button.dataset;
  if (action === 'all') setFilters({ saved: false });
  if (action === 'saved') setFilters({ saved: true });
  if (action === 'category') setFilters({ category: value });
  if (action === 'source') setFilters({ source: value });
  if (action === 'reset')
    setFilters({ query: '', category: '전체', region: '전체', source: '전체', budget: '', saved: false, confirmed: false });
  if (action === 'remove-filter')
    setFilters({
      [value]: ['saved', 'confirmed'].includes(value) ? false : ['category', 'region', 'source'].includes(value) ? '전체' : '',
    });
  if (action === 'page') {
    page = Number(value);
    render();
    $('#results').scrollIntoView({ behavior: 'smooth' });
  }
  if (action === 'save') toggleSave(id);
  if (action === 'uncompare') toggleCompare(id);
  if (action === 'clear-compare') {
    comparedIds = [];
    writeStorage('sisulcheck:compare', comparedIds, true);
    render();
  }
  if (action === 'detail') openModal(id);
  if (action === 'compare' || action === 'guide') openModal(action);
  if (action === 'close-modal') modal.close();
  if (action === 'download') downloadQuestions();
  if (action === 'open-filters') openFilters();
  if (action === 'close-filters') closeFilters();
  if (action === 'retry') loadCatalog();
});
document.addEventListener('change', (event) => {
  const input = event.target;
  if (input.matches('[data-option]'))
    changeOption(input.dataset.option, input.value === '' ? null : Number(input.value));
  else if (input.matches('[data-compare]')) toggleCompare(input.dataset.compare);
  else if (input.id === 'region-filter') setFilters({ region: input.value });
  else if (input.id === 'source-filter') setFilters({ source: input.value });
  else if (input.id === 'vat-filter') setFilters({ confirmed: input.checked });
  else if (input.name === 'budget') setFilters({ budget: input.value });
  else if (input.id === 'saved-filter') setFilters({ saved: input.checked });
  else if (input.id === 'sort') {
    sort = input.value;
    page = 1;
    render();
  }
});
$('#search-input').addEventListener('input', (event) => setFilters({ query: event.target.value }));
$('#search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  $('#results').scrollIntoView({ behavior: 'smooth' });
});
modal.addEventListener('close', () => {
  document.body.classList.remove('dialog-open');
  modalView = null;
});
modal.addEventListener('click', (event) => {
  if (event.target !== modal) return;
  const r = modal.getBoundingClientRect();
  if (
    event.clientX < r.left ||
    event.clientX > r.right ||
    event.clientY < r.top ||
    event.clientY > r.bottom
  )
    modal.close();
});
window.addEventListener('popstate', () => {
  filters = readFilters();
  page = 1;
  render();
});
window.matchMedia('(min-width: 761px)').addEventListener('change', (event) => {
  if (event.matches) closeFilters();
});
document.addEventListener('keydown', (event) => {
  if (!$('#filters').classList.contains('open')) return;
  if (event.key === 'Escape') closeFilters();
  if (event.key !== 'Tab') return;
  const controls = [...$('#filters').querySelectorAll('button,input,select')].filter(
    (element) => element.getClientRects().length,
  );
  const first = controls[0],
    last = controls.at(-1);
  if (event.shiftKey && [first, $('#filters')].includes(document.activeElement)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});

async function loadCatalog() {
  loading = true;
  failed = false;
  render();
  try {
    const response = await fetch('./data/catalog.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error('catalog');
    const data = await response.json();
    if (!Array.isArray(data.items) || !data.items.length) throw new Error('catalog');
    catalog = data;
    items = data.items;
    const validIds = new Set(items.map((item) => item.id));
    comparedIds = comparedIds.filter((id) => validIds.has(id));
    writeStorage('sisulcheck:compare', comparedIds, true);
  } catch {
    failed = true;
  }
  loading = false;
  render();
}
loadCatalog();
