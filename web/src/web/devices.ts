// The one mic, speaker and server client the whole site shares.

import { makeApi } from '../core/api';
import { BrowserMic } from './mic';
import { BrowserSpeaker } from './speaker';

export const api = makeApi(''); // '' = the same PC that served this page
export const mic = new BrowserMic();
export const speaker = new BrowserSpeaker();
