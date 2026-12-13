# Zephium · raport zmian z 13 grudnia 2026

**Stan prac** — kod w katalogu roboczym na Windows x64, bez potwierdzonej kompilacji i bez instalatora. Nie uruchamiano zainstalowanej przeglądarki ani osobistego profilu. Próba `git switch -c feat/tab-layout main` zakończyła się odmową utworzenia `.git/index.lock`. Zmiany pozostają bez commita.

## Co się zmieniło

| Miejsce | Działanie zaimplementowane w kodzie |
| --- | --- |
| Settings → Tabs → Tab layout | Poziomy pasek przenosi zwykłe karty nad stronę. Pionowy układ pozostaje domyślny. Pasek pokazuje favicony, dźwięk, aktywną kartę, menu, zamykanie i nową kartę. Strzałki, Home i End przesuwają fokus. Enter i spacja wybierają kartę. |
| Układ natywny | Rust rezerwuje 44 px logiczne na karty i 36 na zakładki, razem z odstępami. Te same współrzędne obsługują granice paneli i przeciąganie w podzielonym widoku. Ukrycie panelu bocznego chowa oba paski. Wewnętrzne strony narzędzi i Work zachowują własny układ. |
| Nawigacja | Przycisk odświeżania zmienia się w zatrzymanie ładowania. W układzie poziomym Home jest dostępny przy szerokości nagłówka od 220 px. Bez ustawionej strony głównej natywne polecenie otwiera nową kartę. |
| Settings → Appearance → Bookmarks bar | Opcjonalny pasek folderów i zakładek aktywnego profilu, wyłączony w incognito. Środkowy przycisk i Ctrl/Cmd otwierają odnośnik w nowej karcie. Pasek wyświetla do 40 pozycji folderu, reszta jest dostępna w menedżerze. |
| Settings → Appearance → Corner style | Trzy warianty zaokrągleń kontrolek, paneli i kart. |
| Settings → Performance → Energy saver | Wyłączony domyślnie. Zwalnia zapasowy widok i pomija tworzenie kolejnych. Po 60 s zgłasza do uśpienia kwalifikujące się karty, jeśli usypianie jest włączone. Zachowuje wyjątki i osobny czas zwalniania pamięci. Otwarcie nowej strony może potrwać dłużej. |
| Settings → Privacy | Oddzielne informacje o stanie ochrony i aktualizacji filtrów, obsługa błędu transportu oraz blokada ponowienia trwającej aktualizacji. |
| Wyszukiwarka ustawień | Uwzględnia etykiety opcji i nazwy list filtrów. Nowe klucze korzystają z obecnej walidacji, odczytu po zapisie i resetowania preferencji. |
| Downloads | Wyszukiwanie w załadowanych rekordach według pliku lub hosta, filtry stanu, ukrycie globalnego czyszczenia podczas filtrowania. Data jest formatowana raz na grupę przy każdym przeliczeniu listy. |
| Extensions | Wyszukiwanie lokalne, filtry stanu, wykrywanie awarii i oczekujących aktualizacji. Po 12 dodatkowych odczytach statusu użytkownik może odświeżyć go ręcznie. Zmiana profilu unieważnia stary odczyt. Przypięcie czeka na odpowiedź natywną. |

Przeciąganie na górnym pasku zmienia kolejność zwykłych kart najwyższego poziomu. Karty w folderach i podziałach, przypięcia i wskaźniki przechwytywania zachowują swoje wiersze w panelu bocznym. Pasek może pokazywać do nich skróty. Adres pozostał w dotychczasowym panelu. Nowe komunikaty są po angielsku zgodnie z aktywnym katalogiem projektu.

## Weryfikacja

Host Windows x64, Node 24.22.1. Repozytorium wskazuje Node 24.18.0, pnpm 11.17.0 i Rust 1.95.0. Żaden wynik poniżej nie kwalifikuje natywnego WebView2 ani WKWebView.

| Wykonane polecenie | Wynik |
| --- | --- |
| `git diff --check` | Bez błędów. |
| `node --test scripts/test-automatic-pip.mjs scripts/test-record-media-association.mjs scripts/test-content-style-picker.mjs scripts/blocker-scriptlets/library.test.mjs scripts/qualification/macos-popup-recovery.test.mjs` | 28/28. Testy JS, w tym symulacja odzyskiwania popupu macOS. |
| `node --test scripts/ci/audit-dependencies.test.mjs` | 7/8. Brak zainstalowanego stylelint uniemożliwia sprawdzenie poprawki braces. |
| `node scripts/ci/audit-dependencies.mjs` | Brak danych JSON audytu. |
| `node scripts/test-semantic-cdp-action.mjs` | Brak modułu eslint. |
| `corepack pnpm install --frozen-lockfile` i `corepack pnpm build` | Obie próby zatrzymane podczas pobierania pnpm 11.17.0 z registry.npmjs.org, EACCES. Brak lokalnych node_modules. |

Dodatkowe kontrole uruchomiono tymczasowymi skryptami Node z wejścia standardowego. Sprawdzono 44 280 wariantów kolejności kart plus trzy odrzucenia, 1024 kombinacje podziału wierszy między pasek i panel, 100 przypadków filtrowania rozszerzeń, 19 przypadków pobierania i osiem zapytań o ustawienia. Symulacje IPC objęły zapis i odczyt po ponownej inicjalizacji, reset, odmowę zapisu, odświeżanie zakładek oraz obsługę błędów rozszerzeń. Parser TypeScript Node odczytał 36 skryptów. Kontrola składni skryptów nie obejmuje kompilacji szablonów Svelte ani typów.

Nie udało się uruchomić pnpm check, kompilacji interfejsu, kontroli stylów, Vitest ani Playwright. Cargo, rustc i rustup są niedostępne w PATH, więc nie uruchomiono rustfmt, Clippy, nextest, testów aktualizatora i logowania Windows, sprawdzania wygenerowanych powiązań ani kontroli polityk Rust. Nie sprawdzono przypadków Windows QA obejmujących desktop, natywne przechowywanie i dziennik Work. Brak hosta macOS, prób WebKit i kwalifikacji blokowania. Nie wykonano pomiarów Speedometer, JetStream, MotionMark, RAM, CPU, uruchamiania ani częstotliwości odświeżania.

## Granice zmian

Projekt korzysta z WebView2 na Windows i WebKit na macOS. Istniały już menedżer rozszerzeń, instalacja paczek i folderów, obsługa Chrome Web Store oraz parser uprawnień MV2/MV3. Zgodność zależy od API. Według `crates/zephium-webext/src/limits.rs` oba adaptery mają ograniczenia dotyczące sidePanel, paneli DevTools i zastępowania stron wbudowanych. Windows ma ograniczenia nativeMessaging, macOS m.in. webRequestBlocking oraz tabGroups. Nie testowano konkretnych rozszerzeń.

EasyList, EasyPrivacy, listy uBlock Origin, mechanizm aktualizacji i wyjątki dla witryn były już w repozytorium. Nie dodano polskich i dowolnych zewnętrznych subskrypcji, nowych poziomów agresywności, nowej polityki ciasteczek ani ochrony przed fingerprintingiem. Pozostawiono walidację, licencje i wbudowane listy bez zmian.

Do potwierdzenia na obu platformach pozostaje uruchomienie na odizolowanym profilu, przełączanie widoków i profili, przeciąganie, skalowanie DPI, tryb prywatny, przywracanie sesji, rzeczywiste usypianie oraz instalacja rozszerzeń. Nie zmieniano profilu Release ani parametrów GPU bez pomiarów.

## Nowe pliki źródłowe i testy

- `frame/src/features/bookmarks/components/BookmarksBar.svelte`
- `frame/src/features/tabs/components/HorizontalTabs.svelte`
- `frame/src/features/tabs/lib/strip-order.ts`
- `frame/src/features/tabs/tests/strip-order.test.ts`
- `frame/src/features/webext/lib/filter.ts`
- `frame/src/features/webext/tests/filter.test.ts`

## Zmodyfikowane pliki

- `crates/zephium-app/src/shell/operations.rs`
- `crates/zephium-app/src/shell/tabs.rs`
- `crates/zephium-app/src/shell/tests/engine_events.rs`
- `crates/zephium-app/src/shell/tests/operations.rs`
- `crates/zephium-app/src/shell/view_lifecycle.rs`
- `crates/zephium-app/src/shell/window_layout.rs`
- `crates/zephium-core/src/layout.rs`
- `crates/zephium-core/src/preferences.rs`
- `desktop/src/frame_sources.rs`
- `desktop/src/lib.rs`
- `frame/messages/en.json`
- `frame/src/app/browser/BrowserApp.svelte`
- `frame/src/app/browser/Shell.svelte`
- `frame/src/app/browser/tests/RailDrag.component.test.ts`
- `frame/src/domain/appearance/theme.ts`
- `frame/src/domain/preferences/preferences.svelte.ts`
- `frame/src/domain/preferences/tests/preferences.svelte.test.ts`
- `frame/src/domain/webext/tests/refresh.svelte.test.ts`
- `frame/src/domain/webext/tests/review.svelte.test.ts`
- `frame/src/domain/webext/webext.svelte.ts`
- `frame/src/features/bookmarks/index.ts`
- `frame/src/features/bookmarks/lib/bookmarks-session.svelte.ts`
- `frame/src/features/bookmarks/tests/bookmarks-session.svelte.test.ts`
- `frame/src/features/downloads/components/DownloadsList.svelte`
- `frame/src/features/downloads/tests/DownloadsList.component.test.ts`
- `frame/src/features/settings/components/ProtectionControls.svelte`
- `frame/src/features/settings/components/sections/AppearancePage.svelte`
- `frame/src/features/settings/components/sections/PerformancePage.svelte`
- `frame/src/features/settings/components/sections/TabsPage.svelte`
- `frame/src/features/settings/lib/catalog.ts`
- `frame/src/features/settings/lib/settings-model.ts`
- `frame/src/features/settings/tests/PerformancePage.component.test.ts`
- `frame/src/features/settings/tests/ProtectionControls.component.test.ts`
- `frame/src/features/settings/tests/settings-model.test.ts`
- `frame/src/features/sidebar/components/SidebarHeader.svelte`
- `frame/src/features/sidebar/tests/SidebarHeader.component.test.ts`
- `frame/src/features/tabs/index.ts`
- `frame/src/features/tabs/lib/sidebar-model.ts`
- `frame/src/features/tabs/tests/sidebar-model.test.ts`
- `frame/src/features/webext/components/WebExtensionManager.svelte`
- `frame/src/features/webext/tests/WebExtensionManager.component.test.ts`
- `frame/src/styles/axes/density.css`
