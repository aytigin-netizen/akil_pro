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

## Canlı yayın

`main` dalına yapılan her push, GitHub Actions ile GitHub Pages dağıtımını
başlatır. İlk dağıtımdan önce GitHub deposunda **Settings → Pages → Build and
deployment → Source** alanından **GitHub Actions** seçilmelidir. Site adresi:
https://aytigin-netizen.github.io/akil_pro/

## Bileşen

Ana görselleştirme [src/components/DusunurIliskiVeEtkiAgi.tsx](./src/components/DusunurIliskiVeEtkiAgi.tsx)
dosyasındadır. Varsayılan veri seti bileşenin içindedir; özel kayıt, portre,
kronoloji ve etkileşim verileri bileşen özellikleriyle verilebilir.

Varsayılan düşünür portreleri `public/images/` altındaki SVG dosyalarında
bulunur ve bileşen tarafından otomatik eşlenir. Bunlar temsili illüstrasyonlardır;
gerçek portrelerle değiştirmek veya özel görsel eklemek için dosyaları bu klasöre
koyup `portraitMap` özelliğinde `/images/dosya.jpg` biçiminde eşleyin.