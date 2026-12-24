# Hurda

Tarayıcıda çalışan, gövdesi gerçekten ezilen araba oyunu. Kurulum yok.

**[Oyunu aç](https://opperator04.github.io/hurda-oyunu/)** (yaklaşık 47 MB, bilgisayar ve klavye için)

![90 km/h ve üstü duvar kazalarından sonra iki araç](belge/kaza.jpg)

- **Yumuşak gövde fiziği:** her araç birbirine kirişlerle bağlı yüzlerce düğümden oluşur ve saniyede 2000 adım hesaplanır. Sac buruşur, cam çatlar, parçalar kopar.
- **Yedi araç:** spor, sedan, kamyonet, şehir arabası, V8 kupe, SUV ve minibüs. Her birinin kokpiti, göstergesi, motoru ve sesi ayrıdır.
- **Harita:** test sahası, çarpışma duvarı, atlama rampası, dağ yolu, köy ve arazi.

## Tuşlar

| Tuş | İş |
|---|---|
| W A S D | Gaz, fren, direksiyon |
| Boşluk | El freni |
| Esc | Menü (araç ve yer seçimi) |
| C | Kamera |
| R | Onar |
| J | Ağır çekim |
| B | İskelet görünümü |
| F + fare | Parçayı tutup çek |

Hepsi menüde, Ayarlar sekmesinde yazar.

## Geliştirme

```
npm install
npm run build   # hurda.html üretir
npm test
```

Kod yapısı [SOZLESME.md](SOZLESME.md), kullanılan modeller ve lisansları [KAYNAKLAR.md](KAYNAKLAR.md) dosyasında.
