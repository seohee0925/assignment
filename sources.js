export const sources = [
  { id: 'yeoshin', name: '여신티켓', kind: '시술 플랫폼', origin: 'https://www.yeoshin.co.kr', path: /^\/event\/mobile\/\d+$/ },
  { id: 'babitalk', name: '바비톡', kind: '시술 플랫폼', origin: 'https://babitalk.com', path: /^\/events\/\d+$/ },
  { id: 'ston', name: '스톤클리닉', kind: '병원 공식', origin: 'https://stonclinic.com', path: /^\/promotion\/[a-z][a-z-]*$/ },
  { id: 'da', name: '디에이의원 명동', kind: '병원 공식', origin: 'https://daclinicmd.com', path: /^\/ko\/event\/[a-z][a-z-]*$/ },
];

export function sourceOf(value) {
  try {
    const url = new URL(value);
    if (url.username || url.password || url.search) return null;
    const source = sources.find((entry) => entry.origin === url.origin && entry.path.test(url.pathname));
    if (!source || (url.hash && !(source.id === 'da' && /^#prices-product-[a-z0-9-]+$/.test(url.hash)))) return null;
    return source;
  } catch {
    return null;
  }
}

export const validItemId = (value) => typeof value === 'string' &&
  /^(?:\d+|babitalk-\d+|ston-[a-z][a-z-]*|da-[a-z0-9]+(?:-[a-z0-9]+)*)$/.test(value);
