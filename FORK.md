# OpenClaw fork · održavanje

- Original: openclaw/openclaw. Cilj za sve naše izmene je nenadV91/openclaw, nikada upstream.
- GitHub main je kopija originalnog main-a bez naših commitova. Lokalna radna kopija na main se ne menja automatski.
- custom je integraciona grana. Za novu funkciju krenuti od ažurnog custom, koristiti odvojeni worktree i feature/<ime>, zatim PR prema custom. Ne raditi rebase zajedničkih grana ili force push.
- stable označava poslednju prihvaćenu osnovu; inicijalno je to 27a4c6da6. Pomeriti samo posle zelenog CI, ručnog testa i odobrenja vlasnika. Sačuvati stari SHA. Iz čiste custom kopije: git push origin HEAD:refs/heads/stable (bez force).
- Odobrenje promocije nije odobrenje instalacije na aktivan Gateway.

## Sinhronizacija

Mac LaunchAgent ai.openclaw.fork-sync pokreće instaliranu kopiju fork-tools/sync.zsh svakih 21600 sekundi dok je korisnik prijavljen i Mac radi. Potrebna je aktivna gh prijava sa pravom pisanja u fork. Log: ~/Library/Logs/openclaw-fork-sync.log. Ručno: zsh fork-tools/sync.zsh. Zaustavljanje: launchctl bootout gui/$(id -u)/ai.openclaw.fork-sync. Posle menjanja skripte pregledati izmene i posebno ažurirati instaliranu kopiju.

Samo fast-forward originalnog main-a na fork main, potom jedan PR main → custom. Novi commitovi osvežavaju postojeći PR. Merge commit zadržava istoriju; ne brisati main. Ne spajati bez pregleda. Ako postoji konflikt, ne popravljati ga na main. Iz custom napraviti integration/<datum>, spojiti origin/main u nju, rešiti konflikte i proveriti PR prema custom. Ako main divergira, posao staje bez resetovanja.

Custom integration se pokreće na push u custom i PR prema custom. GitHub ne zakazuje pull_request za konfliktne grane. Ne koristiti pull_request_target za izvršavanje tuđeg koda.

## Lokalni test na Macu

U ~/code/openclaw-custom proveriti git status -sb, pa po potrebi git pull --ff-only origin custom.
Za novu verziju: pnpm install --frozen-lockfile && pnpm build && pnpm ui:build.
Pokretanje: ./fork-tools/local.zsh start. U drugom terminalu iz istog direktorijuma: ./fork-tools/local.zsh ui.
Profil oc-test, lokalni port 19789. Prekinuti sa Ctrl+C. Ne koristiti --force, ne povezivati produkcione kanale i ne kopirati produkcionu bazu ili autentifikaciju. Profil nije sandbox za nepoverljiv kod. Podesiti samo odobrene modele i proveriti naplatu pre slanja.
Kao vlasnik izabrati Group chat → +, najmanje dva agenta i koordinatora. Proveriti jednu poruku koordinatoru, @svi, citiranje, stop/retry i ponovno otvaranje. Pojedinačne i Multi-agent sesije ostaju odvojene.

## Instalacija i povratak

Nakon odobrenja napraviti proverenu kopiju stanja i zabeležiti verziju, SHA, putanju i način instalacije. Graditi iz konkretnog prihvaćenog SHA u izdvojenom worktree-ju kao gore. Proveriti migracije i testni profil pre prebacivanja servisa. Ne prepisivati originalnu instalaciju niti pokretati dva procesa nad istim stanjem. Za povratak zaustaviti novu instancu, proveriti kompatibilnost šeme i vratiti prethodni build i, samo ako je potrebno i odobreno, odgovarajuću kopiju stanja. Ne vraćati Git istoriju force push-om.
