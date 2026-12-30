import { useSyncExternalStore } from "react";

export type AppLanguage = "pl" | "en" | "uk";

export const LANGUAGE_STORAGE_KEY = "koala-language";
const LANGUAGE_EVENT = "koala-language-change";

const translations: Record<Exclude<AppLanguage, "pl">, Record<string, string>> = {
    en: {
        Aktualności: "News",
        "Poprzednie zadania": "Previous problems",
        Regulamin: "Rules",
        Historia: "History",
        "Wyniki I etapu": "Round 1 results",
        KOALicjA: "KOALicjA",
        Drużyna: "Team",
        Drużyny: "Teams",
        Zadania: "Tasks",
        Zaloguj: "Log in",
        "Przejdź na stronę główną": "Go to homepage",
        "Główna nawigacja": "Main navigation",
        "Panel drużyn": "Team dashboard",
        "Panel drużyny": "Team dashboard",
        "Zadania drużyny": "Team tasks",
        "Zmień swoje dane": "Change your details",
        "Panel administracyjny": "Administration dashboard",
        "Zmień hasło": "Change password",
        "Moje sesje": "My sessions",
        "Wylogowywanie…": "Logging out…",
        Wyloguj: "Log out",
        "Włącz jasny motyw": "Enable light theme",
        "Włącz ciemny motyw": "Enable dark theme",
        "Wybierz język strony": "Choose site language",
        "Język strony": "Site language",
        "Materiały konkursowe": "Competition materials",
        "Sprawdź wyniki poszczególnych serii i sumę I etapu konkursu.":
            "View the results for each series and the Round 1 total.",
        Edycja: "Edition",
        "Edycja konkursu": "Competition edition",
        "Nie udało się pobrać wszystkich danych. Wyświetlana lista może być niepełna.":
            "Some data could not be loaded. The list may be incomplete.",
        "Nie udało się pobrać wszystkich danych. Lista może być niepełna.":
            "Some data could not be loaded. The list may be incomplete.",
        "Nie udało się pobrać listy koalicjantów. Spróbuj ponownie później.":
            "Could not load the contributors. Please try again later.",
        "Osoby współtworzące konkurs": "People behind the competition",
        "Organizator KOALA": "KOALA organizer",
        "Regulamin konkursu": "Competition rules",
        "Nie udało się pobrać regulaminu. Spróbuj ponownie później.":
            "Could not load the rules. Please try again later.",
        "Regulamin nie został jeszcze opublikowany.": "The rules have not been published yet.",
        "O konkursie": "About the competition",
        "Wpisy z poprzednich edycji": "Posts from previous editions",
        "Brak zakończonych edycji konkursu.": "There are no completed editions yet.",
        "Brak wpisów dla tej edycji.": "There are no posts for this edition.",
        "Historia konkursu nie została jeszcze opublikowana.":
            "The competition history has not been published yet.",
        "Nie udało się pobrać wszystkich danych. Część strony może być niedostępna.":
            "Some data could not be loaded. Parts of this page may be unavailable.",
        "Brak dostępnych edycji konkursu.": "No competition editions are available.",
        "Brak materiałów": "No materials",
        "Dla wybranej edycji nie dodano jeszcze zadań ani dokumentów.":
            "No problems or documents have been added for this edition yet.",
        "Otwórz PDF": "Open PDF",
        "Nie rozpoczęto jeszcze aktywnej edycji konkursu.": "No competition edition is active yet.",
        "Dla trwającej edycji nie opublikowano jeszcze żadnych wiadomości.":
            "No news has been published for the current edition yet.",
        "Brak aktualności": "No news",
        Przypięty: "Pinned",
        Aktualność: "News",
        "Ładowanie widoku…": "Loading page…",
        "Kombinatoryka · Algorytmika · Logika": "Combinatorics · Algorithms · Logic",
        "Ładowanie aktualności…": "Loading news…",
        "Ładowanie materiałów…": "Loading materials…",
        "Ładowanie koalicjantów…": "Loading contributors…",
        "Ładowanie historii…": "Loading history…",
        "Ładowanie archiwum…": "Loading archive…",
        "Ładowanie regulaminu…": "Loading rules…",
        "Ładowanie wyników…": "Loading results…",
        "Edycje konkursu": "Competition editions",
        "Ranking serii lub suma I etapu": "Series ranking or Round 1 total",
        "Suma I etapu": "Round 1 total",
        "szkoły podstawowe": "primary schools",
        "szkoły ponadpodstawowe": "secondary schools",
        "Spróbuj ponownie": "Try again",
        "Brak opublikowanych rankingów w wybranej edycji.":
            "No rankings have been published for this edition.",
        "Wyniki serii I etapu.": "Round 1 series results.",
        "Łączne wyniki serii I etapu.": "Combined Round 1 series results.",
        "Kolumna awansu pokazuje kwalifikację oznaczoną przez organizatorów w tym rankingu.":
            "The advancement column shows the qualification marked by the organizers in this ranking.",
        "Punkty Twojej drużyny są ukryte w tym rankingu. Skontaktuj się z organizatorami, jeśli potrzebujesz wyjaśnienia.":
            "Your team's points are hidden in this ranking. Contact the organizers if you need more information.",
        "Wielkopolski konkurs matematyczno-informatyczny.":
            "Greater Poland Mathematics and Computing Competition.",
        Organizatorzy: "Organizers",
        Sponsorzy: "Sponsors",
        Patroni: "Patrons",
        "Sprawdź pocztę": "Check your email",
        "Utwórz konto": "Create account",
        "Zaloguj się": "Log in",
        "Aby dokończyć rejestrację, otwórz link otrzymany w wiadomości e-mail.":
            "To finish registration, open the link sent to your email.",
        "Rejestracja jest dostępna dla kapitanów i opiekunów drużyn podczas aktywnej edycji konkursu.":
            "Team captains and guardians can register during an active competition edition.",
        "Użyj loginu lub adresu e-mail przypisanego do konta.":
            "Use the username or email address assigned to your account.",
        "Wysłaliśmy link rejestracyjny na adres:": "We sent a registration link to:",
        "Jeśli wiadomość nie dotarła, sprawdź folder spam lub poczekaj kilka minut. Zalogowanie będzie możliwe po dokończeniu rejestracji.":
            "If the email has not arrived, check your spam folder or wait a few minutes. You can log in after completing registration.",
        "Wróć do logowania": "Back to login",
        "Login lub e-mail": "Username or email",
        Hasło: "Password",
        "Logowanie…": "Logging in…",
        "Nie pamiętasz hasła?": "Forgot your password?",
        "Nie masz konta? Zarejestruj się": "Don't have an account? Register",
        "E-mail": "Email",
        "Rodzaj konta": "Account type",
        Kapitan: "Captain",
        Opiekun: "Guardian",
        "Tworzenie konta…": "Creating account…",
        Zarejestruj: "Register",
        "Nie udało się zalogować. Sprawdź login i hasło.":
            "Could not log in. Check your username and password.",
        "Otwórz nawigację": "Open navigation",
        "Zamknij nawigację": "Close navigation",
        Nawigacja: "Navigation",
        "Zamknij menu użytkownika": "Close user menu",
        "Otwórz menu użytkownika": "Open user menu",
        "Zalogowano jako": "Signed in as",
        "Ładowanie danych…": "Loading account…",
        "Nie udało się pobrać danych konta.": "Could not load account details.",
        "Brak danych konta.": "No account details.",
        "Moderator RODO": "Data protection moderator",
        Edytor: "Editor",
        Recenzent: "Reviewer",
        Administrator: "Administrator",
        "Konto z tym adresem e-mail już istnieje. Zaloguj się na swoje konto.":
            "An account with this email already exists. Please log in.",
        "Bezpieczeństwo konta": "Account security",
        "Ustaw nowe hasło": "Set a new password",
        "Zresetuj hasło": "Reset password",
        "Wprowadź nowe hasło dla konta.": "Enter a new password for your account.",
        "Podaj adres e-mail, a wyślemy link do ustawienia nowego hasła.":
            "Enter your email address and we will send a link to set a new password.",
        "Nowe hasło": "New password",
        "Powtórz nowe hasło": "Repeat new password",
        "Wysyłanie…": "Sending…",
        "Zapisz nowe hasło": "Save new password",
        "Wyślij link": "Send link",
        "Powtórzone hasło nie jest zgodne z nowym hasłem.":
            "The repeated password does not match the new password.",
        Rejestracja: "Registration",
        "Dokończ tworzenie konta": "Complete account setup",
        "Zanim zaczniesz": "Before you begin",
        "Zamknij wprowadzenie": "Close introduction",
        Postęp: "Progress",
        "Poznaj zasady konkursu": "Learn the competition rules",
        "Przeczytaj regulamin konkursu": "Read the competition rules",
        "Twoje dane i prywatność": "Your data and privacy",
        "Co warto wiedzieć?": "What you should know",
        "Panel kapitana": "Captain dashboard",
        "Wybierz serię I etapu i uzupełnij odpowiedzi w imieniu swojej drużyny.":
            "Choose a Round 1 series and submit answers on behalf of your team.",
        "Ładowanie drużyny…": "Loading team…",
        "Twoja drużyna": "Your team",
        "Zarządzaj nazwą drużyny, jej członkami oraz kodem dołączenia opiekuna.":
            "Manage your team name, members, and guardian invitation code.",
        "Nie masz jeszcze drużyny. Utwórz ją, wybierz szkołę i dodaj uczestników konkursu.":
            "You do not have a team yet. Create one, choose a school, and add contest participants.",
        "Wygeneruj kod i przekaż go wybranemu przez Twoją drużynę opiekunowi.":
            "Generate a code and share it with the guardian chosen by your team.",
        "Twoje drużyny": "Your teams",
        "Otrzymaj kod dołączenia od kapitana i użyj go, aby zaopiekować się drużyną. Po dołączeniu będziesz mógł zarządzać dokumentami RODO jej członków.":
            "Get an invitation code from a captain to become a guardian of the team. Once you join, you can manage its members' data protection documents.",
        "Kod dołączenia ma ograniczony czas ważności, więc jeśli nie możesz dołączyć do drużyny, poproś kapitana o wygenerowanie nowego kodu.":
            "Invitation codes expire. If you cannot join the team, ask its captain to generate a new code.",
        "Wyświetlana drużyna": "Selected team",
        "Zaopiekuj się drużyną": "Become a team guardian",
        "Kod dołączenia": "Invitation code",
        "Zaopiekowanie…": "Joining as guardian…",
        "Zaopiekuj się": "Become guardian",
        "Ładowanie danych drużyny…": "Loading team details…",
        "Nazwa drużyny": "Team name",
        "Zapisz nazwę": "Save name",
        "Zarejestrowana drużyna": "Registered team",
        "Edytuj nazwę": "Edit name",
        "Dodaj członka": "Add member",
        "Zgoda RODO": "Data protection consent",
        Uczestnik: "Participant",
        "Usuń drużynę": "Delete team",
        "Dołączanie…": "Joining…",
        Dołącz: "Join",
        "Utwórz nową drużynę": "Create a new team",
        "Utwórz drużynę": "Create team",
        "Tworzenie…": "Creating…",
        "Dodaj członków drużyny": "Add team members",
        "Członkowie drużyny": "Team members",
        "Kapitan drużyny": "Team captain",
        "Dodawanie…": "Adding…",
        "Dodaj osoby": "Add people",
        "Wpisy dotyczące bieżącej edycji konkursu KOALA.":
            "Posts about the current edition of the KOALA competition.",
        "Ostatnia aktualizacja": "Last updated",
        Utworzono: "Created",
        Edytowano: "Edited",
        "Pobierz PDF": "Download PDF",
        "Status nazwy": "Name status",
        "Do weryfikacji": "Pending review",
        Zaakceptowana: "Approved",
        "Kontakt do kapitana": "Captain contact",
        "Opiekun drużyny": "Team guardian",
        "Ważny do": "Valid until",
        "Brak aktywnego kodu.": "No active code.",
        "Wygeneruj nowy kod": "Generate a new code",
        "Wygeneruj kod": "Generate code",
        "Tworzenie PDF…": "Creating PDF…",
        "Wybierz szkołę": "Choose a school",
        "Kliknij odpowiedni wiersz w tabeli.": "Click the appropriate row in the table.",
        "Wybrano:": "Selected:",
        "Podaj imię i nazwisko osób, które chcesz dodać do drużyny.":
            "Enter the names of the people you want to add to the team.",
        Osoba: "Person",
        Imię: "First name",
        Nazwisko: "Last name",
        "Seria I etapu": "Round 1 series",
        Zadanie: "Problem",
        "Odpowiedź": "Answer",
        "Odpowiedzi można zmieniać do": "Answers can be changed until",
        "Obowiązuje ostatnia zapisana odpowiedź na każdy podpunkt.":
            "The last saved answer for each part is the one that counts.",
        "Termin minął. Możesz przeglądać zapisane odpowiedzi.":
            "The deadline has passed. You can review saved answers.",
        znaków: "characters",
        "Odpowiedź zapisana.": "Answer saved.",
        "Niezapisane zmiany. Zapisz odpowiedź przed przejściem dalej.":
            "Unsaved changes. Save your answer before continuing.",
        "Zapisz odpowiedź": "Save answer",
        "Wpisz odpowiedź mieszczącą się w limicie znaków.":
            "Enter an answer within the character limit.",
        "Odpowiedź została zapisana.": "Answer saved.",
        "Odpowiedź zmieniono w innym oknie. Skopiuj swoją treść i odśwież stronę przed ponownym zapisem.":
            "The answer was changed in another window. Copy your text and refresh the page before saving again.",
        "Ładowanie formularzy…": "Loading forms…",
        "Nie ma obecnie serii dostępnych dla tej drużyny.":
            "There are no series available for this team right now.",
        "Brak zadań dla wybranej serii i poziomu szkoły.":
            "There are no problems for the selected series and school level.",
        Anuluj: "Cancel",
        "Zapisywanie…": "Saving…",
        "Usuwanie…": "Deleting…",
        "Nie udało się pobrać drużyny.": "Could not load the team.",
        "Nie znaleziono drużyny przypisanej do tego konta.":
            "No team is associated with this account.",
    },
    uk: {
        Aktualności: "Новини",
        "Poprzednie zadania": "Попередні завдання",
        Regulamin: "Правила",
        Historia: "Історія",
        "Wyniki I etapu": "Результати І етапу",
        KOALicjA: "KOALicjA",
        Drużyna: "Команда",
        Drużyny: "Команди",
        Zadania: "Завдання",
        Zaloguj: "Увійти",
        "Przejdź na stronę główną": "Перейти на головну сторінку",
        "Główna nawigacja": "Головна навігація",
        "Panel drużyn": "Панель команд",
        "Panel drużyny": "Панель команди",
        "Zadania drużyny": "Завдання команди",
        "Zmień swoje dane": "Змінити свої дані",
        "Panel administracyjny": "Панель адміністратора",
        "Zmień hasło": "Змінити пароль",
        "Moje sesje": "Мої сеанси",
        "Wylogowywanie…": "Вихід…",
        Wyloguj: "Вийти",
        "Włącz jasny motyw": "Увімкнути світлу тему",
        "Włącz ciemny motyw": "Увімкнути темну тему",
        "Wybierz język strony": "Виберіть мову сайту",
        "Język strony": "Мова сайту",
        "Materiały konkursowe": "Матеріали конкурсу",
        "Sprawdź wyniki poszczególnych serii i sumę I etapu konkursu.":
            "Перегляньте результати серій і загальний результат І етапу.",
        Edycja: "Випуск",
        "Edycja konkursu": "Випуск конкурсу",
        "Nie udało się pobrać wszystkich danych. Wyświetlana lista może być niepełna.":
            "Не вдалося завантажити всі дані. Список може бути неповним.",
        "Nie udało się pobrać wszystkich danych. Lista może być niepełna.":
            "Не вдалося завантажити всі дані. Список може бути неповним.",
        "Nie udało się pobrać listy koalicjantów. Spróbuj ponownie później.":
            "Не вдалося завантажити учасників. Спробуйте пізніше.",
        "Osoby współtworzące konkurs": "Організатори конкурсу",
        "Organizator KOALA": "Організатор KOALA",
        "Regulamin konkursu": "Правила конкурсу",
        "Nie udało się pobrać regulaminu. Spróbuj ponownie później.":
            "Не вдалося завантажити правила. Спробуйте пізніше.",
        "Regulamin nie został jeszcze opublikowany.": "Правила ще не опубліковано.",
        "O konkursie": "Про конкурс",
        "Wpisy z poprzednich edycji": "Публікації попередніх випусків",
        "Brak zakończonych edycji konkursu.": "Завершених випусків конкурсу ще немає.",
        "Brak wpisów dla tej edycji.": "Для цього випуску публікацій немає.",
        "Historia konkursu nie została jeszcze opublikowana.":
            "Історію конкурсу ще не опубліковано.",
        "Nie udało się pobrać wszystkich danych. Część strony może być niedostępna.":
            "Не вдалося завантажити всі дані. Частина сторінки може бути недоступна.",
        "Brak dostępnych edycji konkursu.": "Немає доступних випусків конкурсу.",
        "Brak materiałów": "Матеріалів немає",
        "Dla wybranej edycji nie dodano jeszcze zadań ani dokumentów.":
            "До цього випуску ще не додано завдань або документів.",
        "Otwórz PDF": "Відкрити PDF",
        "Nie rozpoczęto jeszcze aktywnej edycji konkursu.":
            "Активний випуск конкурсу ще не розпочався.",
        "Dla trwającej edycji nie opublikowano jeszcze żadnych wiadomości.":
            "Для поточного випуску новин ще немає.",
        "Brak aktualności": "Новин немає",
        Przypięty: "Закріплено",
        Aktualność: "Новина",
        "Ładowanie widoku…": "Завантаження сторінки…",
        "Kombinatoryka · Algorytmika · Logika": "Комбінаторика · Алгоритми · Логіка",
        "Ładowanie aktualności…": "Завантаження новин…",
        "Ładowanie materiałów…": "Завантаження матеріалів…",
        "Ładowanie koalicjantów…": "Завантаження учасників…",
        "Ładowanie historii…": "Завантаження історії…",
        "Ładowanie archiwum…": "Завантаження архіву…",
        "Ładowanie regulaminu…": "Завантаження правил…",
        "Ładowanie wyników…": "Завантаження результатів…",
        "Edycje konkursu": "Випуски конкурсу",
        "Ranking serii lub suma I etapu": "Рейтинг серії або підсумок І етапу",
        "Suma I etapu": "Підсумок І етапу",
        "szkoły podstawowe": "початкові школи",
        "szkoły ponadpodstawowe": "середні школи",
        "Spróbuj ponownie": "Спробувати ще раз",
        "Brak opublikowanych rankingów w wybranej edycji.": "Для цього випуску рейтингів ще немає.",
        "Wyniki serii I etapu.": "Результати серії І етапу.",
        "Łączne wyniki serii I etapu.": "Загальні результати серій І етапу.",
        "Kolumna awansu pokazuje kwalifikację oznaczoną przez organizatorów w tym rankingu.":
            "У стовпці проходу вказано кваліфікацію, визначену організаторами.",
        "Punkty Twojej drużyny są ukryte w tym rankingu. Skontaktuj się z organizatorami, jeśli potrzebujesz wyjaśnienia.":
            "Бали вашої команди приховано в цьому рейтингу. Зверніться до організаторів, якщо потрібне пояснення.",
        "Wielkopolski konkurs matematyczno-informatyczny.":
            "Великопольський математично-інформатичний конкурс.",
        Organizatorzy: "Організатори",
        Sponsorzy: "Спонсори",
        Patroni: "Патрони",
        "Sprawdź pocztę": "Перевірте пошту",
        "Utwórz konto": "Створити обліковий запис",
        "Zaloguj się": "Увійти",
        "Aby dokończyć rejestrację, otwórz link otrzymany w wiadomości e-mail.":
            "Щоб завершити реєстрацію, відкрийте посилання з електронного листа.",
        "Rejestracja jest dostępna dla kapitanów i opiekunów drużyn podczas aktywnej edycji konkursu.":
            "Капітани та наставники команд можуть зареєструватися під час активного випуску конкурсу.",
        "Użyj loginu lub adresu e-mail przypisanego do konta.":
            "Введіть ім’я користувача або електронну адресу облікового запису.",
        "Wysłaliśmy link rejestracyjny na adres:":
            "Ми надіслали посилання для реєстрації на адресу:",
        "Jeśli wiadomość nie dotarła, sprawdź folder spam lub poczekaj kilka minut. Zalogowanie będzie możliwe po dokończeniu rejestracji.":
            "Якщо лист не надійшов, перевірте папку зі спамом або зачекайте кілька хвилин. Увійти можна буде після завершення реєстрації.",
        "Wróć do logowania": "Повернутися до входу",
        "Login lub e-mail": "Ім’я користувача або електронна пошта",
        Hasło: "Пароль",
        "Logowanie…": "Вхід…",
        "Nie pamiętasz hasła?": "Забули пароль?",
        "Nie masz konta? Zarejestruj się": "Немає облікового запису? Зареєструйтеся",
        "E-mail": "Електронна пошта",
        "Rodzaj konta": "Тип облікового запису",
        Kapitan: "Капітан",
        Opiekun: "Наставник",
        "Tworzenie konta…": "Створення облікового запису…",
        Zarejestruj: "Зареєструватися",
        "Nie udało się zalogować. Sprawdź login i hasło.":
            "Не вдалося увійти. Перевірте ім’я користувача та пароль.",
        "Otwórz nawigację": "Відкрити навігацію",
        "Zamknij nawigację": "Закрити навігацію",
        Nawigacja: "Навігація",
        "Zamknij menu użytkownika": "Закрити меню користувача",
        "Otwórz menu użytkownika": "Відкрити меню користувача",
        "Zalogowano jako": "Ви увійшли як",
        "Ładowanie danych…": "Завантаження даних облікового запису…",
        "Nie udało się pobrać danych konta.": "Не вдалося завантажити дані облікового запису.",
        "Brak danych konta.": "Дані облікового запису відсутні.",
        "Moderator RODO": "Модератор із захисту даних",
        Edytor: "Редактор",
        Recenzent: "Рецензент",
        Administrator: "Адміністратор",
        "Konto z tym adresem e-mail już istnieje. Zaloguj się na swoje konto.":
            "Обліковий запис із цією адресою вже існує. Увійдіть у нього.",
        "Bezpieczeństwo konta": "Безпека облікового запису",
        "Ustaw nowe hasło": "Встановити новий пароль",
        "Zresetuj hasło": "Скинути пароль",
        "Wprowadź nowe hasło dla konta.": "Введіть новий пароль для облікового запису.",
        "Podaj adres e-mail, a wyślemy link do ustawienia nowego hasła.":
            "Введіть адресу електронної пошти, і ми надішлемо посилання для встановлення нового пароля.",
        "Nowe hasło": "Новий пароль",
        "Powtórz nowe hasło": "Повторіть новий пароль",
        "Wysyłanie…": "Надсилання…",
        "Zapisz nowe hasło": "Зберегти новий пароль",
        "Wyślij link": "Надіслати посилання",
        "Powtórzone hasło nie jest zgodne z nowym hasłem.":
            "Повторний пароль не збігається з новим.",
        Rejestracja: "Реєстрація",
        "Dokończ tworzenie konta": "Завершіть створення облікового запису",
        "Zanim zaczniesz": "Перш ніж почати",
        "Zamknij wprowadzenie": "Закрити вступ",
        Postęp: "Прогрес",
        "Poznaj zasady konkursu": "Ознайомтеся з правилами конкурсу",
        "Przeczytaj regulamin konkursu": "Прочитайте правила конкурсу",
        "Twoje dane i prywatność": "Ваші дані та приватність",
        "Co warto wiedzieć?": "Що варто знати",
        "Panel kapitana": "Панель капітана",
        "Wybierz serię I etapu i uzupełnij odpowiedzi w imieniu swojej drużyny.":
            "Оберіть серію першого етапу та надішліть відповіді від імені своєї команди.",
        "Ładowanie drużyny…": "Завантаження команди…",
        "Nie udało się pobrać drużyny.": "Не вдалося завантажити команду.",
        "Nie znaleziono drużyny przypisanej do tego konta.":
            "Для цього облікового запису не знайдено команду.",
        "Twoja drużyna": "Ваша команда",
        "Zarządzaj nazwą drużyny, jej członkami oraz kodem dołączenia opiekuna.":
            "Керуйте назвою команди, її учасниками та кодом запрошення наставника.",
        "Nie masz jeszcze drużyny. Utwórz ją, wybierz szkołę i dodaj uczestników konkursu.":
            "У вас ще немає команди. Створіть її, оберіть школу та додайте учасників конкурсу.",
        "Wygeneruj kod i przekaż go wybranemu przez Twoją drużynę opiekunowi.":
            "Створіть код і передайте його наставнику, якого обрала ваша команда.",
        "Twoje drużyny": "Ваші команди",
        "Otrzymaj kod dołączenia od kapitana i użyj go, aby zaopiekować się drużyną. Po dołączeniu będziesz mógł zarządzać dokumentami RODO jej członków.":
            "Отримайте код запрошення від капітана, щоб стати наставником команди. Після приєднання ви зможете керувати документами щодо захисту даних її учасників.",
        "Kod dołączenia ma ograniczony czas ważności, więc jeśli nie możesz dołączyć do drużyny, poproś kapitana o wygenerowanie nowego kodu.":
            "Код запрошення має обмежений термін дії. Якщо не вдається приєднатися, попросіть капітана створити новий код.",
        "Wyświetlana drużyna": "Обрана команда",
        "Zaopiekuj się drużyną": "Станьте наставником команди",
        "Kod dołączenia": "Код запрошення",
        "Zaopiekowanie…": "Приєднання як наставник…",
        "Zaopiekuj się": "Стати наставником",
        "Ładowanie danych drużyny…": "Завантаження даних команди…",
        "Nazwa drużyny": "Назва команди",
        "Zapisz nazwę": "Зберегти назву",
        "Zarejestrowana drużyna": "Зареєстрована команда",
        "Edytuj nazwę": "Змінити назву",
        "Dodaj członka": "Додати учасника",
        "Zgoda RODO": "Згода на обробку даних",
        Uczestnik: "Учасник",
        "Usuń drużynę": "Видалити команду",
        "Dołączanie…": "Приєднання…",
        Dołącz: "Приєднатися",
        "Utwórz nową drużynę": "Створити нову команду",
        "Utwórz drużynę": "Створити команду",
        "Tworzenie…": "Створення…",
        "Dodaj członków drużyny": "Додати учасників команди",
        "Członkowie drużyny": "Учасники команди",
        "Kapitan drużyny": "Капітан команди",
        "Dodawanie…": "Додавання…",
        "Dodaj osoby": "Додати людей",
        "Wpisy dotyczące bieżącej edycji konkursu KOALA.":
            "Публікації про поточний випуск конкурсу KOALA.",
        "Ostatnia aktualizacja": "Останнє оновлення",
        Utworzono: "Створено",
        Edytowano: "Відредаговано",
        "Pobierz PDF": "Завантажити PDF",
        "Status nazwy": "Статус назви",
        "Do weryfikacji": "На перевірці",
        Zaakceptowana: "Підтверджено",
        "Kontakt do kapitana": "Контакт капітана",
        "Opiekun drużyny": "Наставник команди",
        "Ważny do": "Дійсний до",
        "Brak aktywnego kodu.": "Немає активного коду.",
        "Wygeneruj nowy kod": "Створити новий код",
        "Wygeneruj kod": "Створити код",
        "Tworzenie PDF…": "Створення PDF…",
        "Wybierz szkołę": "Оберіть школу",
        "Kliknij odpowiedni wiersz w tabeli.": "Натисніть відповідний рядок у таблиці.",
        "Wybrano:": "Обрано:",
        "Podaj imię i nazwisko osób, które chcesz dodać do drużyny.":
            "Введіть імена людей, яких хочете додати до команди.",
        Osoba: "Особа",
        Imię: "Ім’я",
        Nazwisko: "Прізвище",
        "Seria I etapu": "Серія першого етапу",
        Zadanie: "Завдання",
        "Odpowiedź": "Відповідь",
        "Odpowiedzi można zmieniać do": "Відповіді можна змінювати до",
        "Obowiązuje ostatnia zapisana odpowiedź na każdy podpunkt.":
            "Для кожного підпункту враховується остання збережена відповідь.",
        "Termin minął. Możesz przeglądać zapisane odpowiedzi.":
            "Термін минув. Ви можете переглянути збережені відповіді.",
        znaków: "символів",
        "Odpowiedź zapisana.": "Відповідь збережено.",
        "Niezapisane zmiany. Zapisz odpowiedź przed przejściem dalej.":
            "Є незбережені зміни. Збережіть відповідь, перш ніж продовжити.",
        "Zapisz odpowiedź": "Зберегти відповідь",
        "Wpisz odpowiedź mieszczącą się w limicie znaków.":
            "Введіть відповідь у межах допустимої кількості символів.",
        "Odpowiedź została zapisana.": "Відповідь збережено.",
        "Odpowiedź zmieniono w innym oknie. Skopiuj swoją treść i odśwież stronę przed ponownym zapisem.":
            "Відповідь змінено в іншому вікні. Скопіюйте свій текст і оновіть сторінку перед повторним збереженням.",
        "Ładowanie formularzy…": "Завантаження форм…",
        "Nie ma obecnie serii dostępnych dla tej drużyny.":
            "Наразі для цієї команди немає доступних серій.",
        "Brak zadań dla wybranej serii i poziomu szkoły.":
            "Для обраної серії та рівня школи немає завдань.",
        Anuluj: "Скасувати",
        "Zapisywanie…": "Збереження…",
        "Usuwanie…": "Видалення…",
    },
};

let currentLanguage: AppLanguage = (() => {
    try {
        const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
        return stored === "en" || stored === "uk" ? stored : "pl";
    } catch {
        return "pl";
    }
})();
document.documentElement.lang = currentLanguage;

const listeners = new Set<() => void>();

export const getLanguage = () => currentLanguage;

export const subscribeLanguage = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

export const setLanguage = (language: AppLanguage) => {
    currentLanguage = language;
    document.documentElement.lang = language;
    try {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    } catch {
        // Keep the selected language in the current page if storage is unavailable.
    }
    listeners.forEach((listener) => listener());
    window.dispatchEvent(new CustomEvent(LANGUAGE_EVENT));
};

export const translate = (text: string, language = currentLanguage) =>
    language === "pl" ? text : (translations[language][text] ?? text);

export const useLanguage = () => {
    const language = useSyncLanguage();
    return { language, t: (text: string) => translate(text, language), setLanguage };
};

function useSyncLanguage(): AppLanguage {
    return useSyncExternalStore(subscribeLanguage, getLanguage, () => "pl");
}
