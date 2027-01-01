// Colours along the edges of each pre-rendered room, so modelled bays continue the image behind them.
import type { Hex } from '../../core/types';
import type { RoomId } from '../../rooms/catalog';
import { ROOM_LEVEL } from '../../rooms/pin';

/** Median colour of the left wall, right wall, floor and ceiling of each layer, as packed hex. */
const EDGES: Partial<Record<RoomId, string>> = {
  'lobby-gates': 'a7a7a38a929e7f86945f666d',
  'lobby-concierge': '86919e9e9ea3848b94696d75',
  'lobby-sandstone': '807063807063a7b7c5b7ccd6',
  'lobby-cream': '9d9994a39c9989898e93968e',
  'boutique-quiet': '9d9da29a9a9e9292928a8a92',
  'tea-merchant': '59442762523eaba69ac4b599',
  'phone-kiosk': 'a3aaaca7abb37375789a9ea3',
  'bag-store': '8c8c8494928a9e9ea1ad9e8c',
  'cafe-roastery': '9d9d9d9e9c998e8c84969694',
  'cafe-mall': 'a19182a79686aba19a72512f',
  'cafe-chain': 'b0b0a8b2b2aa3a3b44a8a29a',
  'lounge-heritage': 'bfafa1bfafa3bea199eeb784',
  'trattoria': 'ad9c8ebdb3a08c7170895c40',
  'sushi-counter': '5c473daa8068ce854bc89a7f',
  'diner-casual': 'c3c5ceb3b3bb55453dc0af99',
  'chinese-formal': '9273597d654ab2ada7cbc8c2',
  'kopi-old': 'b4babba7a7ac7b7c83bba399',
  'kopi-hawker': '8d897f968c83656561afb7bb',
  'kopi-neighbourhood': 'a7a7a5bbbab3374148b7b8ba',
  'kopi-toast': '717973c4bfbba3a3a3b1a799',
  'goldsmith': '9ca39e999e9a969e9e9f9a98',
  'jeweller-modern': 'b0b0aaafafa89d9d99c4c4bc',
  'florist': 'b3b2acaca79ea9a7a3afafa7',
  'tcm-hall': '847f6d443221999c99bdcad0',
  'tailor': '79786b999e998f968fd4dcdc',
  'salon': '9b9c9ea0a1a382827caa9d8c',
  'clinic': 'a0a3a7a4a7ad707575adb4b7',
  'minimart': 'a3a3a5868b86959595b7b7be',
  'pharmacy': '616367616469787878a7aaad',
  'bar': '9d8478b394845f575bd3c8b8',
  'bakery': '928d898f897e574a3ec5d4dc',
  'fast-food': 'a4afb5bfc4cc575350a3b2b7',
  'drinks-kiosk': '9ea7af969ea57b7d82b2b7bd',
  'zichar': 'a8a39e8e8777968886cecdc8',
  'indian-eatery': 'a5a6a59696917c807c9d9d9e',
  'fashion-store': '9ea7af7b7b7b8b8983ccbba3',
  'optician': '74716d6a614a89898a969da2',
  'bookshop': '5e53594e484a94949aac9e8b',
  'gift-shop': '625a53757975969ea1c9d8e0',
  'homeware': '7c746db5b5b2929189d1d1c9',
  'gallery': 'a19ea3a2a2a77b7b7c737375',
  'bank-branch': '1a447dc2bbad97978ac4bfb5',
  'money-changer': 'bab6b3b7b3af87878bb3b3b4',
  'gym': '86968e898c8e363b3ecedfe9',
  'laundry': '9a9ca1b4b7bf7d7d82c2c4cb',
  'provisions': '6e5e54afb7b7959792c9d0d0',
  'studio-office': '9ea3a89a9ea344332ba5998c',
  'vacant-unit': 'a7a7a7a7a7a7a8a8ac8c8c92',
  'hotel-lobby-grand': '8c8c7d8e8e83969c9ea2a199',
  'hotel-lobby-boutique': '9aa3ab8e969e614830b7c1cb',
  'condo-lobby': '9b99948a89899ba2a59d9b95',
  'condo-lobby-small': 'a59d99aca49e9d9d9d6d7072',
  'korean-grill': '9b9da39a9da34d4d4fa3978e',
  'reflexology': 'ac9b8baa9986958c809a8269',
  'clan-hall': 'a8afb5a3abaf47352dcbdbe1',
  'craft-shop': '5f52465b4f479c958ebfa799',
  'tcm-modern': '9192928d8e8d8e8e91b4bbc5',
  'goldsmith-white': '8e9c9e9aa7ad7d868796a2a7',
  'bakery-cafe': 'bdc4ccb3b3b3424141ac9a86',
  'barber': 'c7a18ba17b635b5f67d3e2e8',
  'dried-goods': 'a2aaa9695d518f8e87c3ced1',
  'pub': '61a79e5c9d995f5c65cdccd0',
  'noodle-house': 'adafafafb0b087847ca1a7ad',
  'bak-kwa': '84605e84605eaeb2b7b4b0aa',
  'dessert-cafe': 'bfbdb8a3a3a389898aa3a3a7',
};

/** Per-room level applied by the room shader. */
export const roomLevel = (id: RoomId) => ROOM_LEVEL[id] ?? 1;

export interface Tones { left: Hex; right: Hex; floor: Hex; ceil: Hex }
/** Edge colours of a room as seen from the street. */
export function tonesOf(id: RoomId, flip: boolean): Tones {
  const s = EDGES[id] ?? '8a847a8a847a6a655e7a766e', at = (i: number): Hex => '#' + s.slice(i * 6, i * 6 + 6);
  return { left: at(flip ? 1 : 0), right: at(flip ? 0 : 1), floor: at(2), ceil: at(3) };
}
