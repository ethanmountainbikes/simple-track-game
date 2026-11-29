export type Hair = 'crop' | 'buzz' | 'ponytail' | 'braids' | 'shaved' | 'curls'

export type Look = {
  name: string
  skin: string
  skinLine: string
  hair: string
  hairStyle: Hair
  singlet: string
  singletDeep: string
  trim: string
  shorts: string
  shoe: string
  sole: string
  bib: string
}

export const HAIR_STYLES: readonly Hair[] = ['crop', 'buzz', 'ponytail', 'braids', 'shaved', 'curls']

export const LOOKS: readonly Look[] = [
  {
    name: 'Navy crop',
    skin: '#e7b08a',
    skinLine: '#c48462',
    hair: '#2a211c',
    hairStyle: 'crop',
    singlet: '#1e4d86',
    singletDeep: '#163864',
    trim: '#f2c14e',
    shorts: '#173968',
    shoe: '#f4f1ea',
    sole: '#241c19',
    bib: '#f7f4ef',
  },
  {
    name: 'Crimson',
    skin: '#c68642',
    skinLine: '#8d5a2b',
    hair: '#1a120e',
    hairStyle: 'crop',
    singlet: '#b4232c',
    singletDeep: '#8c1520',
    trim: '#f4f1ea',
    shorts: '#f4f1ea',
    shoe: '#1c2430',
    sole: '#f2c14e',
    bib: '#1c2430',
  },
  {
    name: 'White and green',
    skin: '#8d5524',
    skinLine: '#5c3716',
    hair: '#140e0c',
    hairStyle: 'buzz',
    singlet: '#f7f4ef',
    singletDeep: '#d9d3c7',
    trim: '#1f7a4d',
    shorts: '#1f7a4d',
    shoe: '#f2c14e',
    sole: '#241c19',
    bib: '#1f7a4d',
  },
  {
    name: 'Sky ponytail',
    skin: '#f0c2a0',
    skinLine: '#d39a78',
    hair: '#4a3428',
    hairStyle: 'ponytail',
    singlet: '#3aa0d8',
    singletDeep: '#2178a8',
    trim: '#f7f4ef',
    shorts: '#1c3f66',
    shoe: '#f7f4ef',
    sole: '#1c3f66',
    bib: '#14324f',
  },
  {
    name: 'Gold buzz',
    skin: '#a86b3c',
    skinLine: '#7a4c28',
    hair: '#1b140f',
    hairStyle: 'buzz',
    singlet: '#f0b429',
    singletDeep: '#d59212',
    trim: '#1c2430',
    shorts: '#1c2430',
    shoe: '#f7f4ef',
    sole: '#1c2430',
    bib: '#1c2430',
  },
  {
    name: 'Orange curls',
    skin: '#d9a07a',
    skinLine: '#b57a58',
    hair: '#2c1810',
    hairStyle: 'curls',
    singlet: '#e36a2c',
    singletDeep: '#c24e16',
    trim: '#1c2430',
    shorts: '#2e3138',
    shoe: '#2e3138',
    sole: '#f7f4ef',
    bib: '#f7f4ef',
  },
  {
    name: 'Violet braids',
    skin: '#5c3317',
    skinLine: '#3b2010',
    hair: '#120c0a',
    hairStyle: 'braids',
    singlet: '#6d4bd0',
    singletDeep: '#4d3499',
    trim: '#f2c14e',
    shorts: '#f2c14e',
    shoe: '#f7f4ef',
    sole: '#241c19',
    bib: '#f7f4ef',
  },
  {
    name: 'Black and red',
    skin: '#f3d0b5',
    skinLine: '#e0b08c',
    hair: '#d8b15a',
    hairStyle: 'crop',
    singlet: '#1b1e27',
    singletDeep: '#11131a',
    trim: '#d7263d',
    shorts: '#d7263d',
    shoe: '#f7f4ef',
    sole: '#1b1e27',
    bib: '#f7f4ef',
  },
]

export function resolveLook(index: number, hair?: Hair | null): Look {
  const count = LOOKS.length
  const base = LOOKS[((index % count) + count) % count] ?? LOOKS[0]
  if (!hair || hair === base.hairStyle) return base
  return { ...base, hairStyle: hair }
}

export function nextHair(current: Hair): Hair {
  const index = HAIR_STYLES.indexOf(current)
  return HAIR_STYLES[(index + 1) % HAIR_STYLES.length] ?? 'crop'
}
