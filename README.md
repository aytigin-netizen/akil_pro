# Düşünür İlişki ve Etki Ağı

Anadolu düşünürlerini ortak şehirler, tarihsel çağdaşlık ve belgelenmiş etkileşim
bağları üzerinden gösteren React + D3.js uygulaması.

## Geliştirme

```bash
npm install
npm run dev
```

Vite geliştirme sunucusunun yazdırdığı yerel adresi tarayıcıda açın.

## Derleme

```bash
npm run build
npm run preview
```

## Bileşen

Ana görselleştirme [src/components/DusunurIliskiVeEtkiAgi.tsx](./src/components/DusunurIliskiVeEtkiAgi.tsx)
dosyasındadır. Varsayılan veri seti bileşenin içindedir; özel kayıt, portre,
kronoloji ve etkileşim verileri bileşen özellikleriyle verilebilir.

Portre dosyaları bu projeye dahil değildir. Portre eklemek için görselleri
`public/images/` altına koyup `portraitMap` özelliğinde `/images/dosya.jpg`
biçiminde eşleyin.