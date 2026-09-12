const fs = require('fs');
const buf = fs.readFileSync('D:\\\\Telegram yuklanishlar\\\\2026_2027_dars_jadvali_1_yarim_yillik_1_kurs_03_09_2026_9_база.roz');
let str = '';
for (let i = 0; i < buf.length; i++) {
  if (buf[i] >= 32 && buf[i] <= 126) {
    str += String.fromCharCode(buf[i]);
  } else {
    str += ' ';
  }
}
const words = str.match(/\w{4,}/g) || [];
console.log(words.slice(0, 50).join(', '));
