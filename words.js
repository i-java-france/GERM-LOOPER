(() => {
const groups = [
  {
    level: "A1", topic: "Alltag", words: [
      ["der Morgen", "morning", "Am Morgen trinke ich einen Tee."],
      ["die Uhr", "clock; watch", "Die Uhr hängt an der Wand."],
      ["das Handy", "mobile phone", "Mein Handy liegt auf dem Tisch."],
      ["der Bus", "bus", "Der Bus kommt um acht Uhr."],
      ["die Straße", "street", "Unsere Straße ist sehr ruhig."],
      ["der Termin", "appointment", "Ich habe heute einen Termin."],
      ["die Wohnung", "apartment", "Die Wohnung hat zwei Zimmer."]
    ]
  },
  {
    level: "A1", topic: "Freundschaft", words: [
      ["der Freund", "friend (male)", "Mein Freund wohnt ganz in der Nähe."],
      ["die Freundin", "friend (female)", "Meine Freundin spielt gern Tennis."],
      ["zusammen", "together", "Wir kochen heute zusammen."],
      ["helfen", "to help", "Kannst du mir bitte helfen?"],
      ["nett", "nice; kind", "Deine Nachbarn sind sehr nett."],
      ["besuchen", "to visit", "Am Samstag besuchen wir unsere Freunde."],
      ["lachen", "to laugh", "Wir lachen über den Film."]
    ]
  },
  {
    level: "A1", topic: "Arbeit", words: [
      ["der Beruf", "profession; job", "Mein Beruf ist interessant."],
      ["der Chef", "boss", "Der Chef kommt um neun Uhr."],
      ["arbeiten", "to work", "Meine Eltern arbeiten heute lange."],
      ["die Pause", "break", "In der Pause trinken wir Kaffee."],
      ["pünktlich", "on time", "Der Zug ist heute pünktlich."],
      ["die Kollegin", "female colleague", "Meine Kollegin spricht Englisch."],
      ["lernen", "to learn", "Ich lerne neue Wörter."]
    ]
  },
  {
    level: "A1", topic: "Liebe", words: [
      ["der Kuss", "kiss", "Sie gibt ihm einen Kuss."],
      ["lieben", "to love", "Wir lieben unsere kleine Stadt."],
      ["das Herz", "heart", "Auf der Karte ist ein rotes Herz."],
      ["romantisch", "romantic", "Das kleine Café ist sehr romantisch."],
      ["der Brief", "letter", "Er schreibt einen Brief an seine Freundin."],
      ["vermissen", "to miss someone", "Ich vermisse dich sehr."],
      ["zusammen", "together", "Sie wohnen seit einem Jahr zusammen."]
    ]
  },
  {
    level: "A1", topic: "Reisen", words: [
      ["der Zug", "train", "Unser Zug fährt um zehn Uhr ab."],
      ["der Bahnhof", "train station", "Der Bahnhof ist nicht weit."],
      ["die Fahrkarte", "ticket", "Eine Fahrkarte nach Berlin, bitte."],
      ["reisen", "to travel", "Wir reisen im Sommer nach Italien."],
      ["die Stadt", "city", "Die Stadt hat einen schönen Park."],
      ["das Hotel", "hotel", "Das Hotel ist direkt am Meer."],
      ["die Karte", "map; card", "Auf der Karte finden wir den Weg."]
    ]
  },
  {
    level: "A1", topic: "Familie", words: [
      ["die Mutter", "mother", "Meine Mutter macht einen Apfelkuchen."],
      ["der Vater", "father", "Mein Vater liest die Zeitung."],
      ["das Kind", "child", "Das Kind spielt im Garten."],
      ["die Schwester", "sister", "Meine Schwester wohnt in Hamburg."],
      ["der Bruder", "brother", "Mein Bruder hat ein neues Fahrrad."],
      ["die Oma", "grandmother", "Am Sonntag besuchen wir die Oma."],
      ["der Opa", "grandfather", "Der Opa erzählt eine Geschichte."]
    ]
  },
  {
    level: "A1", topic: "Essen", words: [
      ["das Brot", "bread", "Zum Frühstück esse ich Brot mit Käse."],
      ["der Apfel", "apple", "Der Apfel ist süß und knackig."],
      ["das Wasser", "water", "Ein Glas Wasser, bitte."],
      ["kochen", "to cook", "Heute koche ich eine Suppe."],
      ["essen", "to eat", "Wir essen gern zusammen."],
      ["lecker", "delicious", "Die Nudeln sind wirklich lecker."],
      ["die Milch", "milk", "Für den Kakao brauche ich Milch."]
    ]
  },
  {
    level: "A1", topic: "Freizeit", words: [
      ["der Sport", "sport", "Sport macht mir viel Spaß."],
      ["die Musik", "music", "Im Auto hören wir Musik."],
      ["spielen", "to play", "Die Kinder spielen im Park."],
      ["das Buch", "book", "Das Buch ist sehr spannend."],
      ["tanzen", "to dance", "Am Abend tanzen wir zusammen."],
      ["der Park", "park", "Im Park treffen wir unsere Freunde."],
      ["die Freizeit", "free time", "In meiner Freizeit male ich gern."]
    ]
  },
  {
    level: "A2", topic: "Alltag", words: [
      ["der Einkauf", "shopping; purchase", "Nach der Arbeit erledige ich den Einkauf."],
      ["die Rechnung", "bill; invoice", "Können Sie mir bitte die Rechnung bringen?"],
      ["der Schlüssel", "key", "Ich habe meinen Schlüssel zu Hause vergessen."],
      ["die Nachbarin", "female neighbor", "Unsere Nachbarin gießt die Blumen."],
      ["aufstehen", "to get up", "Unter der Woche stehe ich früh auf."],
      ["die Hausaufgabe", "homework", "Nach dem Abendessen mache ich meine Hausaufgaben."],
      ["bequem", "comfortable", "Der neue Sessel ist sehr bequem."]
    ]
  },
  {
    level: "A2", topic: "Freundschaft", words: [
      ["das Vertrauen", "trust", "Vertrauen ist für eine Freundschaft wichtig."],
      ["sich verabreden", "to arrange to meet", "Wir verabreden uns für Freitag."],
      ["zuverlässig", "reliable", "Auf meine Freunde kann ich mich verlassen."],
      ["der Vorschlag", "suggestion", "Dein Vorschlag klingt wirklich gut."],
      ["sich entschuldigen", "to apologize", "Ich entschuldige mich für die Verspätung."],
      ["die Einladung", "invitation", "Danke für die Einladung zum Essen."],
      ["gemeinsam", "together; jointly", "Gemeinsam finden wir eine Lösung."]
    ]
  },
  {
    level: "A2", topic: "Arbeit", words: [
      ["die Bewerbung", "application", "Sie schickt ihre Bewerbung an die Firma."],
      ["der Arbeitsplatz", "workplace", "Mein Arbeitsplatz ist im zweiten Stock."],
      ["die Besprechung", "meeting", "Die Besprechung beginnt in fünf Minuten."],
      ["der Feierabend", "end of the workday", "Nach Feierabend gehe ich ins Schwimmbad."],
      ["verdienen", "to earn", "Er verdient sein Geld als Koch."],
      ["die Erfahrung", "experience", "Sie hat viel Erfahrung im Verkauf."],
      ["sich bewerben", "to apply", "Ich bewerbe mich um eine neue Stelle."]
    ]
  },
  {
    level: "A2", topic: "Liebe", words: [
      ["die Beziehung", "relationship", "Ihre Beziehung ist schon sehr lange glücklich."],
      ["sich verlieben", "to fall in love", "Die beiden haben sich im Urlaub verliebt."],
      ["ehrlich", "honest", "Ein ehrliches Gespräch hilft uns weiter."],
      ["die Überraschung", "surprise", "Er plant eine kleine Überraschung für sie."],
      ["sich kümmern um", "to care for", "Sie kümmert sich liebevoll um ihren Partner."],
      ["der Jahrestag", "anniversary", "Ihren Jahrestag feiern sie in einem Restaurant."],
      ["glücklich", "happy", "Zusammen sind sie sehr glücklich."]
    ]
  },
  {
    level: "A2", topic: "Reisen", words: [
      ["die Unterkunft", "accommodation", "Wir suchen eine günstige Unterkunft am See."],
      ["umsteigen", "to change trains", "In Köln müssen wir in einen anderen Zug umsteigen."],
      ["die Verspätung", "delay", "Wegen einer Verspätung warten wir am Bahnhof."],
      ["der Reiseführer", "travel guide", "Im Reiseführer stehen viele gute Tipps."],
      ["die Jugendherberge", "youth hostel", "Die Jugendherberge liegt nahe am Zentrum."],
      ["erkunden", "to explore", "Am Nachmittag erkunden wir die Altstadt."],
      ["die Abfahrt", "departure", "Die Abfahrt ist um Viertel nach neun."]
    ]
  },
  {
    level: "A2", topic: "Familie", words: [
      ["die Kindheit", "childhood", "In meiner Kindheit lebte ich auf dem Land."],
      ["der Cousin", "cousin", "Mein Cousin besucht uns am Wochenende."],
      ["die Verwandten", "relatives", "An Feiertagen treffen sich alle Verwandten."],
      ["erziehen", "to raise; bring up", "Eltern erziehen ihre Kinder auf unterschiedliche Weise."],
      ["die Feier", "celebration", "Für die Feier backen wir einen Kuchen."],
      ["sich verstehen", "to get along", "Die Geschwister verstehen sich sehr gut."],
      ["der Haushalt", "household", "Wir teilen uns die Arbeit im Haushalt."]
    ]
  },
  {
    level: "A2", topic: "Essen", words: [
      ["die Zutat", "ingredient", "Frische Zutaten machen das Essen besonders gut."],
      ["das Rezept", "recipe", "Für das Rezept braucht man zwei Eier."],
      ["die Speisekarte", "menu", "Darf ich bitte die Speisekarte sehen?"],
      ["braten", "to fry; roast", "Wir braten das Gemüse in einer Pfanne."],
      ["die Nachspeise", "dessert", "Als Nachspeise gibt es Obstsalat."],
      ["scharf", "spicy; hot", "Die Soße ist mir ein bisschen zu scharf."],
      ["bestellen", "to order", "Wir bestellen eine große Pizza."]
    ]
  },
  {
    level: "A2", topic: "Freizeit", words: [
      ["die Ausstellung", "exhibition", "Am Samstag besuchen wir eine Fotoausstellung."],
      ["das Konzert", "concert", "Für das Konzert haben wir Karten gekauft."],
      ["wandern", "to hike", "Im Herbst wandern wir gern in den Bergen."],
      ["die Mannschaft", "team", "Unsere Mannschaft trainiert zweimal pro Woche."],
      ["der Verein", "club; association", "Sie ist seit Jahren in einem Sportverein."],
      ["sich entspannen", "to relax", "Nach dem Spaziergang entspanne ich mich."],
      ["die Freizeitaktivität", "leisure activity", "Schwimmen ist eine beliebte Freizeitaktivität."]
    ]
  },
  {
    level: "B1", topic: "Alltag", words: [
      ["die Entscheidung", "decision", "Nach langem Überlegen traf sie eine Entscheidung."],
      ["die Gewohnheit", "habit", "Es ist eine gute Gewohnheit, jeden Tag zu lesen."],
      ["sich erinnern an", "to remember", "Er erinnert sich gern an seine Schulzeit."],
      ["die Umgebung", "surroundings", "In der neuen Umgebung fühlt sie sich wohl."],
      ["erledigen", "to take care of; complete", "Vor dem Wochenende muss ich noch einiges erledigen."],
      ["die Veränderung", "change", "Die Veränderung im Alltag war zuerst ungewohnt."],
      ["sich beeilen", "to hurry", "Wir müssen uns beeilen, sonst verpassen wir den Bus."]
    ]
  },
  {
    level: "B1", topic: "Freundschaft", words: [
      ["die Unterstützung", "support", "In schwierigen Zeiten ist ihre Unterstützung wichtig."],
      ["aufeinander zählen", "to count on each other", "Gute Freunde können immer aufeinander zählen."],
      ["das Missverständnis", "misunderstanding", "Ein kurzes Gespräch klärte das Missverständnis."],
      ["die Rücksicht", "consideration", "In einer Wohngemeinschaft nimmt jeder Rücksicht."],
      ["offen", "open; frank", "Sie sprechen offen über ihre Probleme."],
      ["der Ausflug", "outing; excursion", "Gemeinsam planen sie einen Ausflug ans Meer."],
      ["sich versöhnen", "to make up", "Nach dem Streit konnten sie sich versöhnen."]
    ]
  },
  {
    level: "B1", topic: "Arbeit", words: [
      ["die Verantwortung", "responsibility", "In dieser Position trägt sie viel Verantwortung."],
      ["die Besprechung", "meeting", "Während der Besprechung sammeln wir neue Ideen."],
      ["die Herausforderung", "challenge", "Der neue Auftrag ist eine spannende Herausforderung."],
      ["die Arbeitsbedingung", "working condition", "Faire Arbeitsbedingungen sind allen wichtig."],
      ["vereinbaren", "to arrange; agree", "Wir müssen einen Termin für das Gespräch vereinbaren."],
      ["die Fähigkeit", "skill; ability", "Teamarbeit ist eine wichtige Fähigkeit."],
      ["die Weiterbildung", "professional development", "Nach der Weiterbildung bekam er neue Aufgaben."]
    ]
  },
  {
    level: "B1", topic: "Liebe", words: [
      ["die Zuneigung", "affection", "Ihre Zuneigung zeigt sich in kleinen Gesten."],
      ["die Erwartung", "expectation", "In einer Beziehung sollte man über Erwartungen sprechen."],
      ["miteinander", "with one another", "Sie können miteinander über alles reden."],
      ["die Nähe", "closeness", "Auch nach dem Umzug blieb die Nähe zwischen ihnen."],
      ["der Kompromiss", "compromise", "Am Ende fanden sie einen fairen Kompromiss."],
      ["vertrauen", "to trust", "Sie vertraut ihrem Partner vollkommen."],
      ["die Gemeinsamkeit", "thing in common", "Musik ist eine wichtige Gemeinsamkeit der beiden."]
    ]
  },
  {
    level: "B1", topic: "Reisen", words: [
      ["die Sehenswürdigkeit", "sight; attraction", "Die Altstadt ist die bekannteste Sehenswürdigkeit."],
      ["die Reisezeit", "travel time; season", "Außerhalb der Ferien ist die Reisezeit oft ruhiger."],
      ["sich zurechtfinden", "to find one's way", "Mit der Karte kann ich mich gut zurechtfinden."],
      ["die Grenze", "border", "Der Zug überquert bald die österreichische Grenze."],
      ["die Buchung", "booking", "Die Buchung des Zimmers ist bereits bestätigt."],
      ["der Eindruck", "impression", "Die Reise hat einen bleibenden Eindruck hinterlassen."],
      ["die Landschaft", "landscape", "Die Landschaft verändert sich hinter dem Pass."]
    ]
  },
  {
    level: "B1", topic: "Familie", words: [
      ["die Erziehung", "upbringing", "Eine gute Erziehung braucht Geduld und Vertrauen."],
      ["die Generation", "generation", "Jede Generation bringt eigene Ideen mit."],
      ["die Verantwortung", "responsibility", "Die Familie übernimmt gemeinsam Verantwortung."],
      ["der Familienalltag", "family life", "Im Familienalltag müssen alle gut zusammenarbeiten."],
      ["die Erinnerung", "memory", "Das Foto weckt eine schöne Erinnerung."],
      ["unterstützen", "to support", "Die Geschwister unterstützen sich gegenseitig."],
      ["der Zusammenhalt", "solidarity; cohesion", "Der Zusammenhalt der Familie gibt ihr Kraft."]
    ]
  },
  {
    level: "B1", topic: "Essen", words: [
      ["die Ernährung", "diet; nutrition", "Eine ausgewogene Ernährung ist wichtig."],
      ["die Mahlzeit", "meal", "Die warme Mahlzeit essen wir meistens abends."],
      ["die Auswahl", "selection", "Das Restaurant bietet eine große Auswahl an Gerichten."],
      ["die Verpackung", "packaging", "Viele achten auf eine umweltfreundliche Verpackung."],
      ["regional", "local; regional", "Der Markt verkauft vor allem regionale Produkte."],
      ["die Ernährung", "diet; nutrition", "Im Kurs sprechen wir über gesunde Ernährung."],
      ["zubereiten", "to prepare", "Für das Fest bereiten wir ein vegetarisches Gericht zu."]
    ]
  },
  {
    level: "B1", topic: "Freizeit", words: [
      ["die Leidenschaft", "passion", "Fotografie ist seit Jahren ihre große Leidenschaft."],
      ["sich engagieren", "to get involved", "Viele Jugendliche engagieren sich im Verein."],
      ["der Wettbewerb", "competition", "Beim Wettbewerb gewann das Team den ersten Preis."],
      ["die Veranstaltung", "event", "Die Veranstaltung findet im Freien statt."],
      ["der Ausgleich", "balance; counterbalance", "Gartenarbeit ist für ihn ein guter Ausgleich."],
      ["die Gelegenheit", "opportunity", "Im Urlaub hatten wir Gelegenheit, viel zu wandern."],
      ["kreativ", "creative", "In ihrer Freizeit arbeitet sie an kreativen Projekten."]
    ]
  },
  {
    level: "B2", topic: "Alltag", words: [
      ["die Vereinbarkeit", "compatibility; work-life balance", "Flexible Zeiten verbessern die Vereinbarkeit von Beruf und Familie."],
      ["der Aufwand", "effort; expense", "Der Aufwand für den Umzug war größer als erwartet."],
      ["die Lebensqualität", "quality of life", "Grünflächen erhöhen die Lebensqualität im Viertel."],
      ["sich auseinandersetzen mit", "to engage with", "Wir setzen uns kritisch mit dem Thema auseinander."],
      ["die Maßnahme", "measure; action", "Die neue Maßnahme spart im Alltag viel Zeit."],
      ["unabhängig", "independent", "Sie möchte finanziell unabhängig bleiben."],
      ["die Selbstständigkeit", "independence", "Mit der neuen Aufgabe wächst seine Selbstständigkeit."]
    ]
  },
  {
    level: "B2", topic: "Freundschaft", words: [
      ["die Verbundenheit", "bond; connection", "Trotz der Entfernung spüren sie eine starke Verbundenheit."],
      ["die Verlässlichkeit", "reliability", "Verlässlichkeit ist für eine langjährige Freundschaft entscheidend."],
      ["etwas nachvollziehen", "to understand; relate to", "Ich kann gut nachvollziehen, warum dich das ärgert."],
      ["die Offenheit", "openness", "Ihre Offenheit machte das schwierige Gespräch leichter."],
      ["die Wertschätzung", "appreciation", "Er zeigt seinen Freunden regelmäßig seine Wertschätzung."],
      ["der Zusammenhalt", "solidarity; cohesion", "Der Zusammenhalt der Gruppe blieb auch in Krisen stark."],
      ["sich aussprechen", "to talk things out", "Nach dem Streit wollten sie sich in Ruhe aussprechen."]
    ]
  },
  {
    level: "B2", topic: "Arbeit", words: [
      ["die Arbeitsbelastung", "workload", "Eine klare Planung kann die Arbeitsbelastung verringern."],
      ["die Vereinbarung", "agreement", "Beide Seiten hielten sich an die Vereinbarung."],
      ["die Zuständigkeit", "responsibility; remit", "Die Zuständigkeit für das Projekt wurde neu verteilt."],
      ["die Einschätzung", "assessment", "Ihre Einschätzung der Lage war sehr hilfreich."],
      ["die Voraussetzung", "prerequisite", "Gute Kommunikation ist eine wichtige Voraussetzung."],
      ["die Zusammenarbeit", "collaboration", "Die Zusammenarbeit mit dem Team funktioniert ausgezeichnet."],
      ["aushandeln", "to negotiate", "Die Beschäftigten konnten bessere Bedingungen aushandeln."]
    ]
  },
  {
    level: "B2", topic: "Liebe", words: [
      ["die Partnerschaft", "partnership", "Eine gleichberechtigte Partnerschaft braucht gegenseitigen Respekt."],
      ["die Verbundenheit", "connection; bond", "Gemeinsame Erlebnisse stärken ihre Verbundenheit."],
      ["die Auseinandersetzung", "disagreement; discussion", "Eine konstruktive Auseinandersetzung kann die Beziehung stärken."],
      ["die Kompromissbereitschaft", "willingness to compromise", "Kompromissbereitschaft hilft beiden, eine Lösung zu finden."],
      ["die Rückmeldung", "feedback", "Sie bat ihren Partner um eine ehrliche Rückmeldung."],
      ["sich entfremden", "to become estranged", "Ohne Gespräche können sich Menschen langsam entfremden."],
      ["die Zärtlichkeit", "tenderness", "Eine kleine Geste voller Zärtlichkeit überraschte ihn."]
    ]
  },
  {
    level: "B2", topic: "Reisen", words: [
      ["die Reiseroute", "travel itinerary", "Wegen des Wetters änderten wir unsere Reiseroute."],
      ["die Anbindung", "transport connection", "Das Dorf hat eine gute Anbindung an die Bahn."],
      ["die Auszeit", "time away; break", "Nach dem anstrengenden Jahr nahm sie sich eine Auszeit."],
      ["der Aufenthalt", "stay", "Während des Aufenthalts besuchten wir mehrere Museen."],
      ["sich orientieren", "to find one's bearings", "An der Kreuzung mussten wir uns neu orientieren."],
      ["die Unterkunft", "accommodation", "Die Unterkunft lag außerhalb des überfüllten Zentrums."],
      ["die Reisewarnung", "travel advisory", "Vor der Abreise prüfte er die aktuelle Reisewarnung."]
    ]
  },
  {
    level: "B2", topic: "Familie", words: [
      ["die Lebensphase", "stage of life", "In dieser Lebensphase verändern sich die Bedürfnisse der Familie."],
      ["die Fürsorge", "care", "Die Fürsorge der Angehörigen gab ihr viel Sicherheit."],
      ["die Generationenfrage", "generational issue", "Bei der Generationenfrage treffen oft verschiedene Werte aufeinander."],
      ["der Erziehungsstil", "parenting style", "Die Eltern diskutierten lange über ihren Erziehungsstil."],
      ["die Vereinbarkeit", "compatibility; work-life balance", "Die Vereinbarkeit von Pflege und Arbeit ist eine Herausforderung."],
      ["die Angehörigen", "family members; relatives", "Die Angehörigen trafen gemeinsam eine wichtige Entscheidung."],
      ["die Familienkonstellation", "family constellation", "Jede Familienkonstellation bringt eigene Fragen mit sich."]
    ]
  },
  {
    level: "B2", topic: "Essen", words: [
      ["die Lebensmittelverschwendung", "food waste", "Mit guter Planung lässt sich Lebensmittelverschwendung vermeiden."],
      ["die Herkunft", "origin", "Auf der Speisekarte steht die Herkunft der Zutaten."],
      ["die Zubereitungsart", "method of preparation", "Die schonende Zubereitungsart erhält den Geschmack."],
      ["die Geschmacksrichtung", "flavor profile", "Die Kräuter geben dem Gericht eine frische Geschmacksrichtung."],
      ["nachhaltig", "sustainable", "Das Café verwendet möglichst nachhaltig erzeugte Produkte."],
      ["die Unverträglichkeit", "intolerance", "Wegen einer Unverträglichkeit fragt sie nach den Zutaten."],
      ["die Landwirtschaft", "agriculture", "Regionale Landwirtschaft versorgt viele kleine Märkte."]
    ]
  },
  {
    level: "B2", topic: "Freizeit", words: [
      ["die Auseinandersetzung", "engagement; examination", "Im Buch setzt sich die Autorin mit dem Thema auseinander."],
      ["die Selbstverwirklichung", "self-fulfillment", "Für ihn ist Musik ein Weg zur Selbstverwirklichung."],
      ["die Begeisterung", "enthusiasm", "Ihre Begeisterung für das Theater ist ansteckend."],
      ["die Voraussetzung", "prerequisite", "Regelmäßiges Üben ist eine Voraussetzung für den Wettbewerb."],
      ["die Vielfalt", "diversity", "Das Kulturzentrum zeigt die Vielfalt der Stadt."],
      ["sich widmen", "to devote oneself to", "Am Wochenende widmet sie sich ihrem Garten."],
      ["die Freizeitgestaltung", "leisure activities", "Die Stadt bietet viele Möglichkeiten zur Freizeitgestaltung."]
    ]
  }
];

const topics = [
  "Alltag",
  "Freundschaft",
  "Arbeit",
  "Liebe",
  "Reisen",
  "Familie",
  "Essen",
  "Freizeit"
];

const vocabulary = groups.flatMap(({ level, topic, words }) =>
  words.map(([de, en, example], index) => ({
    id: `${level}-${topic}-${index}`,
    level,
    topic,
    de,
    en,
    example
  }))
);

window.WORT_DUELL_WORDS = { topics, vocabulary };
})();
