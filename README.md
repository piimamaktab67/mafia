# Mafia Noir — do‘stlar bilan 3D onlayn Mafia

Mafia Noir — 6–12 kishi bilan o‘ynaladigan, xona kodi orqali ulanadigan ijtimoiy deduksiya o‘yini. Interfeys 3D perspektivali stol, jonli o‘yinchi o‘rindiqlari, tun/kunduz yoritilishi, maxfiy rol kartalari, taymer, ovozlar va bosqich animatsiyalariga ega. O‘yin telefon va kompyuterga moslashadi.

## Asosiy imkoniyatlar

- **3D stol muhiti:** chuqur yog‘och ramka, yashil felt markaz, yorug‘lik o‘zgarishi, 3D perspektiva, jonli o‘yinchi o‘rindiqlari va tanlangan o‘yinchi effektlari.
- **Maxfiy rollar:** rollar serverda tasodifiy tarqatiladi. Har bir foydalanuvchi faqat o‘z rolini ko‘radi; tirik mafiya a’zolari esa o‘z sheriklarini biladi. O‘yinchi chiqqanda uning roli ochiladi.
- **Tun harakatlari:** mafiya jamoasi nishon tanlaydi; Doktor bir kishini himoya qiladi; Sherif bir kishini tekshiradi va natijani faqat o‘zining maxfiy daftarida ko‘radi.
- **Mafiya ichki chati:** faqat tirik mafiya a’zolari tunda ko‘radi. Kunduzgi muhokama chati esa barcha tirik o‘yinchilar uchun umumiy; chatda spamga qarshi qisqa yuborish oralig‘i bor.
- **Kunduzgi ovoz:** har bir tirik o‘yinchi bitta yashirin ovoz beradi yoki betaraf qoladi. Chiqarish uchun tirik o‘yinchilarning yarmidan ko‘p ovozi kerak; tenglikda hech kim chiqarilmaydi.
- **Server boshqaradigan qoidalar:** rollar, harakatlar, ovozlar, taymerlar va g‘alaba sharti serverda tekshiriladi. Brauzer faqat o‘ziga ruxsat berilgan ma’lumotni oladi.
- **Qayta ulanish:** sahifa yangilansa yoki aloqa uzilsa, o‘sha token bilan xona holati tiklanadi. Xona egasi uzilsa, boshqaruv boshqa ulangan o‘yinchiga o‘tadi.
- **Ovoz va animatsiya:** yengil sintez qilingan effektlar, o‘yin yakunidagi bayram animatsiyasi va `prefers-reduced-motion` qo‘llab-quvvatlovi.

## Rollar va tarkib

| O‘yinchilar | Mafiya tarkibi | Maxsus tinch rollari | Tinch aholi |
|---:|---|---|---:|
| 6 | 1 Mafiya | 1 Sherif, 1 Doktor | 3 |
| 7–9 | 2 Mafiya | 1 Sherif, 1 Doktor | 3–5 |
| 10–11 | 1 Don + 2 Mafiya | 1 Sherif, 1 Doktor | 5–6 |
| 12 | 1 Don + 3 Mafiya | 1 Sherif, 1 Doktor | 6 |

Don ham mafiya jamoasiga kiradi. Sherif tekshirgan Don yoki oddiy Mafiya natijasi `MAFIYA` bo‘ladi.

## Raund qanday o‘tadi

1. **Lobby:** 6–12 o‘yinchi xona kodiga ulanadi. Barcha o‘yinchilar onlayn bo‘lgach, xona egasi boshlaydi.
2. **Rolni ko‘rish — 13 soniya:** har kim o‘zining maxfiy rolini va (mafiya bo‘lsa) sheriklarini ko‘radi.
3. **Tun — 45 soniyagacha:** mafiya a’zolari alohida ovoz beradi; Doktor himoyalaydigan odamni, Sherif tekshiradigan odamni tanlaydi. Zarur rollar harakatni yuborgach tun ertaroq tugaydi.
4. **Tong — 7 soniya:** tun natijasi e’lon qilinadi. O‘yindan chiqqan o‘yinchining roli ochiladi.
5. **Kunduz — 90 soniya:** tiriklar umumiy chatda muhokama qiladi. Xona egasi taymer tugashini kutmasdan ovoz berishni boshlashi mumkin.
6. **Ovoz — 40 soniyagacha:** har bir tirik o‘yinchi bitta o‘yinchini yoki `Betaraf` variantini tanlaydi. Ko‘pchilik bo‘lmasa yoki tenglik bo‘lsa, hech kim chiqarilmaydi.
7. **Hukm — 7 soniya:** chiqarilgan o‘yinchining roli ochiladi. O‘yin tugamagan bo‘lsa, yangi tun boshlanadi.

## G‘alaba sharti

- **Tinch aholi** — tirik mafiya qolmaganda g‘alaba qiladi.
- **Mafiya** — tirik mafiya soni tirik tinch aholi soniga tenglashganda yoki undan oshganda g‘alaba qiladi.

## Muhim qoidalar

- Mafiya o‘z sherigini yoki o‘zini nishon qila olmaydi. Bir nechta mafiya bo‘lsa, tun nishoni ularning ovozlari bo‘yicha aniqlanadi. Eng ko‘p ovoz teng bo‘lsa, o‘sha tunda hech kim chiqarilmaydi.
- Doktor o‘zini ham himoya qilishi mumkin, ammo ayni o‘yinchini ketma-ket ikki kecha himoya qila olmaydi.
- Sherif o‘zini tekshira olmaydi. Tekshiruv natijasi boshqa hech kimga yuborilmaydi.
- Ovoz berishda o‘zingizga ovoz bera olmaysiz. Betaraf ovoz ko‘pchilik hisobiga qo‘shilmaydi.
- O‘yindan chiqqan o‘yinchi harakat yoki ovoz bera olmaydi va chatga yozolmaydi.
- Tungi va ovoz taymeri tugaganda, berilmagan harakatlar/ovozlar bo‘sh qoladi. O‘yin bloklanib qolmaydi.

## Ishga tushirish

### Kerak bo‘ladi
- GitHub akkaunti
- Cloudflare akkaunti (Workers va Durable Objects)
- Node.js 20 yoki yangiroq versiyasi (mahalliy sinov uchun)

### Mahalliy sinov

Loyiha papkasida:

```bash
npm install
npm test
npm run dev
```

Brauzerda Wrangler ko‘rsatgan `localhost` manzilini oching. Haqiqiy ko‘p o‘yinchili sinov uchun bir nechta brauzer yoki telefon orqali bir xil xona havolasiga kiring.

### Cloudflare'ga joylash

1. ZIP faylni oching va ichidagi fayllarni GitHub'dagi yangi, alohida repozitoriyaga yuklang.
2. Cloudflare Dashboard → **Workers & Pages** → **Create** → **Import a repository** orqali repozitoriyni ulang.
3. Build bosqichiga maxsus frontend build buyrug‘i kerak emas. Deploy buyrug‘i sifatida `npm run deploy` dan foydalaning yoki Wrangler konfiguratsiyasi bilan joylang.
4. Cloudflare `workers.dev` manzilini beradi. Uni ochib, 6–12 ta alohida qurilmada sinab ko‘ring.

CLI orqali:

```bash
npm install
npx wrangler login
npm run deploy
```

`wrangler.jsonc` ichida `Room` Durable Object binding va SQLite migration mavjud. Bu loyiha Davra UNO’dan alohida Worker nomi (`mafia-noir`) bilan joylanadi.

## Fayllar

- `public/index.html` — interfeys, 3D stol, animatsiyalar va brauzer mantiqi
- `src/game.js` — rollar, maxfiy harakatlar, ovoz, chat va g‘alaba shartlari
- `src/worker.js` — Cloudflare Worker, WebSocket xonalari va Durable Object saqlashi
- `test/game.test.js` — o‘yin qoidalari uchun avtomatik testlar
- `wrangler.jsonc` — Cloudflare joylash sozlamasi

## Hozirgi versiya chegaralari

O‘yin 6–12 kishilik klassik Mafia yadrosini qo‘llaydi. Qo‘shimcha rollar (masalan, Maniak, Komissar yordamchisi, Advokat), ovozli chat va maxsus turnir rejimi kiritilmagan. Ovozli muhokama uchun ishtirokchilar tashqi ovozli aloqa xizmatidan foydalanishi mumkin. Cloudflare'ga haqiqiy deploy va turli qurilmalarda jonli tarmoq sinovi alohida bajarilishi kerak.
