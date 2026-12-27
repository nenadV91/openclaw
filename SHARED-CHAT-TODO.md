## 0 · Planiranje

- [x] Usaglasiti sa Claudeom i Astrom Native pravila zajedničkog razgovora.
- [x] Proveriti postojeću logiku grupnih razgovora i srodne PR-ove.

## 1 · Prototip — Claude i Astra GPT

- [x] Definisati ugovor sobe, poruke i pojedinačnog izvršavanja.
- [x] Povezati jednu probnu sobu sa dva simulirana agenta preko runGroupThread.
- [x] Dokazati da oba agenta dobijaju isti presek zajedničke istorije.
- [x] Dokazati da drugi agent može da citira prvi odgovor u narednoj rundi.
- [x] Pregledati rezultate i odobriti promene skladišta, dozvola i protokola pre implementacije.

## 2 · Gateway — Claude

- [x] Uvesti trajno čuvanje članstva, redosleda poruka i stanja izvršavanja kroz postojeće verzionisano skladište.
- [x] Proveravati pristup pri svakom čitanju, slanju, pretplati i upravljanju odgovorima.
- [x] Izolovati radne sesije po sobi i agentu bez uvoza privatnih razgovora.
- [x] Implementirati slanje svima bez oznake i pojedinačno pozivanje preko @imena.
- [x] Ograničiti svaki ljudski zahtev na jednu rundu bez automatskog odgovaranja među agentima.
- [x] Sačuvati svaku poruku jednom i povezati odgovor sa autorom i pitanjem.
- [x] Obnoviti prikaz istorije iz snimka sobe posle ponovnog povezivanja.
- [x] Omogućiti prekid i ponavljanje odgovora samo izabranog agenta.
- [x] Obeležiti prekinuta izvršavanja posle restarta bez automatskog ponavljanja poziva.

## 3 · Control UI — Astra Native

- [x] Dodati zasebnu sklopivu sekciju „Grupni chat“ sa izborom članova pri kreiranju sobe.
- [x] Sačuvati automatsko grupisanje „Multi-agent“ i pojedinačne sesije ispod agenata bez duplikata.
- [x] Prikazati primaoce bez dugmadi za ručni izbor.
- [x] Omogućiti preimenovanje, dodavanje agenta, arhiviranje i vraćanje sobe.
- [x] Prikazati zasebne poruke sa autorom, statusom i vezom ka pitanju.
- [x] Dodati kontrole za prekid i ponavljanje po agentu.
- [x] Omogućiti citiranje poruke uz pominjanje drugog agenta.
- [x] Proveriti tastaturu, mobilni prikaz i povratak u razgovor.

## 4 · Integracija — Astra GPT i tim

- [x] Testirati paralelne odgovore, greške, ćutanje agenta i zaštitu od petlji.
- [x] Testirati duplikate, ponovno povezivanje i restart tokom odgovaranja.
- [x] Testirati zabranu pristupa i odvajanje privatnih podataka između soba.
- [x] Testirati prelazak pojedinačne sesije u „Multi-agent“ bez pretvaranja u grupni chat.
- [x] Proveriti da pojedinačni razgovori i postojeći kanali rade nepromenjeno.
- [ ] Demonstrirati zajednički razgovor sva tri agenta sa korisnikom u izolovanom okruženju.
- [x] Dokumentovati upotrebu, ograničenja i postupak povratka na prethodnu verziju.
- [ ] Zatražiti odobrenje pre uključivanja na aktivnom Gateway-u.
