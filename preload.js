const { contextBridge, ipcRenderer } = require('electron');

const send = channel => value => ipcRenderer.send(channel, value);
const on = channel => cb => ipcRenderer.on(channel, (_e, value) => cb(value));

contextBridge.exposeInMainWorld('buddy', {
  toggle: send('toggle'), dragStart: send('dragStart'), drag: send('drag'), dragEnd: send('dragEnd'), hide: send('hide'), quit: send('quit'),
  send: send('send'), stop: send('stop'), newChat: send('newChat'), answer: send('answer'),
  transcribe: wav => ipcRenderer.invoke('transcribe', wav),
  folder: () => ipcRenderer.invoke('folder'),
  pickFolder: () => ipcRenderer.invoke('pickFolder'),
  onPanel: on('panel'), onDocked: on('docked'), onState: on('state'), onText: on('text'), onTool: on('tool'), onAsk: on('ask'), onError: on('error'),
});
