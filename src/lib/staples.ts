import { storage } from './api.js';

/** Things that are always at home and never count as missing; edited on the "Ne pişirsem?" screen */
export const readStaples = () => storage.read('staples', ['su', 'tuz', 'karabiber']);
