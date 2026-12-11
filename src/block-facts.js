import { tr } from './i18n-rtl.js';
// Official info cards (SharePoint, Marketing & Sales). Numbers are copied, not calculated.
// Block IV has no card here. Block II's card does not state a total apartment count.
const L = (ka, en, ru) => ({ ka, en, ru, he: tr('he', en), ar: tr('ar', en) });
const S = (text) => L(text, text, text);
const row = (label, lines) => ({ label, lines });
const group = (title, rows) => ({ title, rows });

const below = L('მიწისქვეშა', 'Below ground', 'Подземных');
const above = L('მიწის ზედა', 'Above ground', 'Надземных');
const height = L('შენობის კონსტრუქციული სიმაღლე', 'Structural height', 'Конструктивная высота');
const parking = L('პარკინგი', 'Parking', 'Паркинг');
const apartments = L('საცხოვრებელი ბინები', 'Apartments', 'Квартиры');
const perFloor = L('სართულზე საცხოვრებელი ბინის რაოდენობა', 'Apartments on a floor', 'Квартир на этаже');
const ceiling = L('ბინის ჭერის სიმაღლე', 'Ceiling height', 'Высота потолка');
const lifts = L('ლიფტები', 'Lifts', 'Лифты');
const stairs = L('კიბის უჯრედი', 'Stair cores', 'Лестничные клетки');
const pedestal = L('პედესტალი', 'Pedestal', 'Цоколь');
const residentialFacade = L('საცხოვრებელი ნაწილი', 'Residential part', 'Жилая часть');
const courtyard = L('გამწვანებული ეზო', 'Landscaped courtyard', 'Озеленённый двор');
const padel = L('პადელის კორტი', 'Padel courts', 'Корты для падела');
const pool = L('საცურაო აუზი და ფიტნეს დარბაზი', 'Swimming pool and fitness gym', 'Бассейн и фитнес-зал');
const food = L('ფუდკორტი', 'Food court', 'Фуд-корт');
const metro = L('მეტრო', 'Metro', 'Метро');
const bus = L('საქალაქო და საქალაქთაშორისო ავტობუსის გაჩერება', 'City and intercity bus stop', 'Остановка городского и междугороднего автобуса');
const phaseII = L('II ფაზა', 'Phase II', 'II фаза');
const two = S('2');

const storeys = L('სართულიანობა', 'Storeys', 'Этажность');
const uses = L('ფუნქციების გადანაწილება', 'Uses', 'Назначение');
const facade = L('საფასადე მასალა', 'Facade material', 'Материал фасада');
const amenities = L('ინფრასტრუქტურა', 'Amenities', 'Инфраструктура');
const transport = L('საზოგადოებრივი ტრანსპორტი', 'Public transport', 'Общественный транспорт');

const floors6to36 = L('6 სართული - 36 სართული', 'Floors 6–36', 'Этажи 6–36');
const floors31 = L('ჯამური სართულების რაოდენობა 31', 'Total floors 31', 'Всего этажей 31');
const terracotta = L('ტერაკოტა', 'Terracotta', 'Терракота');
const fibre = L('ფიბროცემენტი', 'Fibre cement', 'Фиброцемент');
const metro2 = L('2 წუთი', '2 minutes', '2 минуты');
const bus5 = L('5 წუთი', '5 minutes', '5 минут');
const lifts2 = L('2 სატვირთო, 2 სამგზავრო', '2 goods lifts, 2 passenger lifts', '2 грузовых, 2 пассажирских');

function phaseOneSheet(officeArea, apartmentRows, courtValue) {
  return [
    group(storeys, [
      row(below, [two]),
      row(above, [S('36')]),
      row(height, [officeArea.height]),
    ]),
    group(uses, [
      row(parking, [
        officeArea.parkingFloors,
        L('ჯამური სართულების რაოდენობა - 4', 'Total floors — 4', 'Всего этажей — 4'),
        L('ჯამური პარკირების რაოდენობა (1 ფაზა) – 880', 'Total parking spaces (phase 1) — 880', 'Всего машиномест (фаза 1) — 880'),
      ]),
      row(L('კომერციული სივრცე (1 ფაზა)', 'Commercial space (phase 1)', 'Коммерческая площадь (фаза 1)'), [
        L('-1 სართული, 1 სართული', 'Floors -1 and 1', 'Этажи -1 и 1'),
        L('ჯამური სართულების რაოდენობა 2', 'Total floors 2', 'Всего этажей 2'),
        L('ჯამური კვადრატული მოცულობა 18467 კვ/მ', 'Total area 18467 sq.m', 'Общая площадь 18467 кв. м'),
      ]),
      row(L('საოფისე სივრცე (2 ბლოკი)', 'Office space (block 2)', 'Офисная площадь (блок 2)'), [
        L('5 სართული', 'Floor 5', '5 этаж'),
        L('ჯამური სართულების რაოდენობა 1', 'Total floors 1', 'Всего этажей 1'),
        officeArea.office,
      ]),
      row(apartments, [
        floors6to36,
        officeArea.residentialFloors,
        ...(officeArea.apartmentTotal ? [officeArea.apartmentTotal] : []),
      ]),
      row(perFloor, apartmentRows),
      row(ceiling, [L('2,95 მ', '2,95 m', '2,95 м')]),
      row(lifts, [lifts2]),
      row(stairs, [two]),
    ]),
    group(facade, [
      row(pedestal, [terracotta]),
      row(residentialFacade, [fibre]),
    ]),
    group(amenities, [
      row(courtyard, [L('8000 კვ.მ', '8000 sq.m', '8000 кв. м')]),
      row(L('გამწვანებული ტერასა (1 ფაზა)', 'Landscaped terrace (phase 1)', 'Озеленённая терраса (фаза 1)'), [
        L('7451 კვ.მ, ნიშნული - 5 სართული', '7451 sq.m, level — floor 5', '7451 кв. м, отметка — 5 этаж'),
      ]),
      row(padel, [two]),
      row(L('ფეხბურთისა და კალათბურთის მოედნები', 'Football and basketball courts', 'Футбольная и баскетбольная площадки'), [courtValue]),
      row(pool, [phaseII]),
      row(food, [phaseII]),
    ]),
    group(transport, [
      row(metro, [metro2]),
      row(bus, [bus5]),
    ]),
  ];
}

const mix = (count, studio, one, twoBed) => [
  L(`${count} ბინა`, `${count} apartments`, `${count} квартир`),
  L(`სტუდიო - ${studio}`, `Studio — ${studio}`, `Студия — ${studio}`),
  L(`ერთ-საძინებლიანი - ${one}`, `One-bedroom — ${one}`, `Однокомнатные — ${one}`),
  L(`ორ-საძინებლიანი - ${twoBed}`, `Two-bedroom — ${twoBed}`, `Двухкомнатные — ${twoBed}`),
];

export const BLOCK_FACT_IDS = ['I', 'II', 'III'];

export const BLOCK_FACTS = {
  I: phaseOneSheet(
    {
      height: L('128 მ', '128 m', '128 м'),
      parkingFloors: L('-2 სართული; 2 სართული; 3 სართული; 4 სართული.', 'Floors -2, 2, 3 and 4.', 'Этажи -2, 2, 3 и 4.'),
      office: L('ჯამური კვადრატული მოცულობა 894.41 კვ/მ', 'Total area 894.41 sq.m', 'Общая площадь 894.41 кв. м'),
      residentialFloors: floors31,
      apartmentTotal: L('ჯამური ბინების რაოდენობა 527', 'Total apartments 527', 'Всего квартир 527'),
    },
    mix(17, 3, 10, 4),
    S('1'),
  ),
  II: phaseOneSheet(
    {
      height: L('122.5 მ', '122.5 m', '122.5 м'),
      parkingFloors: L('-2 სართული - კომერციული პარკინგი', 'Floor -2 — commercial parking', 'Этаж -2 — коммерческий паркинг'),
      office: L('ჯამური კვადრატული მოცულობა 950.72 კვ/მ', 'Total area 950.72 sq.m', 'Общая площадь 950.72 кв. м'),
      residentialFloors: L('ჯამური საცხოვრებელი სართულების რაოდენობა 31', 'Total residential floors 31', 'Всего жилых этажей 31'),
    },
    mix(19, 4, 11, 4),
    S('1 - 1'),
  ).map((section, index) => {
    if (index !== 1) return section;
    const rows = section.rows.map((item) => {
      if (item.label !== parking) return item;
      return row(parking, [
        L('-2 სართული - კომერციული პარკინგი', 'Floor -2 — commercial parking', 'Этаж -2 — коммерческий паркинг'),
        L('2, 3, 4 - საცხოვრებელი პარკინგი', 'Floors 2, 3, 4 — residential parking', 'Этажи 2, 3, 4 — жилой паркинг'),
        L('ჯამური სართულების რაოდენობა - 4', 'Total floors — 4', 'Всего этажей — 4'),
        L('ჯამური პარკირების რაოდენობა (1 ფაზა) – 880', 'Total parking spaces (phase 1) — 880', 'Всего машиномест (фаза 1) — 880'),
      ]);
    });
    return group(section.title, rows);
  }),
  III: [
    group(L('ბლოკი', 'Block', 'Блок'), [
      row(L('საკადასტრო კოდი', 'Cadastral code', 'Кадастровый код'), [S('01.17.13.038.062')]),
      row(L('მისამართი', 'Address', 'Адрес'), [
        S('ქალაქი თბილისი, ქ. წამებულის გამზ N 65 / N 69 /'),
        S('ჭრელაშვილის ქ. N 4-ის მიმდებარედ'),
      ]),
      row(L('ლოკაცია', 'Location', 'Локация'), [{ ...S('https://maps.app.goo.gl/yjHsaDTAJHt8hhGR7'), href: 'https://maps.app.goo.gl/yjHsaDTAJHt8hhGR7' }]),
    ]),
    group(storeys, [
      row(below, [two]),
      row(above, [S('36')]),
      row(height, [L('127,30 მეტრი', '127,30 m', '127,30 м')]),
    ]),
    group(uses, [
      row(parking, [
        L('-2 სართული: კომერციული პარკინგი;', 'Floor -2: commercial parking;', 'Этаж -2: коммерческий паркинг;'),
        L('2, 3, სართული: საცხოვრებლის პარკინგი;', 'Floors 2 and 3: residential parking;', 'Этажи 2 и 3: жилой паркинг;'),
        L('ჯამური სართულების რაოდენობა: 3 სართული', 'Total floors: 3', 'Всего этажей: 3'),
        L('ჯამური პარკირების რაოდენობა (II ფაზა) – 618 პარკინგი', 'Total parking spaces (phase II) — 618', 'Всего машиномест (фаза II) — 618'),
      ]),
      row(L('კომერციული მოლის სივრცე (I-II ფაზა)', 'Shopping-mall space (phases I–II)', 'Площадь торгового молла (фазы I–II)'), [
        L('-1 სართული, 1 სართული', 'Floors -1 and 1', 'Этажи -1 и 1'),
        L('ჯამური სართულების რაოდენობა: 2 სართული', 'Total floors: 2', 'Всего этажей: 2'),
        L('ჯამური კვადრატული მოცულობა (I-II ფაზა)', 'Total area (phases I–II)', 'Общая площадь (фазы I–II)'),
        L('32.000 კვ/მ', '32.000 sq.m', '32.000 кв. м'),
      ]),
      row(L('ფიტნესი და საოფისე სივრცე', 'Fitness and office space', 'Фитнес и офисная площадь'), [
        L('4 სართული', 'Floor 4', '4 этаж'),
        L('ჯამური სართულების რაოდენობა: 1', 'Total floors: 1', 'Всего этажей: 1'),
        L('ჯამური კვადრატული მოცულობა: 9.119 კვ.მ', 'Total area: 9.119 sq.m', 'Общая площадь: 9.119 кв. м'),
      ]),
      row(L('საოფისე სივრცე (3 ბლოკი)', 'Office space (block 3)', 'Офисная площадь (блок 3)'), [
        L('5 სართული', 'Floor 5', '5 этаж'),
        L('ჯამური სართულების რაოდენობა 1', 'Total floors 1', 'Всего этажей 1'),
        L('ჯამური კვადრატული მოცულობა 1.306 კვ/მ', 'Total area 1.306 sq.m', 'Общая площадь 1.306 кв. м'),
      ]),
      row(apartments, [floors6to36, floors31]),
      row(perFloor, [
        L('19 ბინა სართულზე', '19 apartments on a floor', '19 квартир на этаже'),
        L('4 სტუდიო', '4 studios', '4 студии'),
        L('11 ერთ-საძინებლიანი', '11 one-bedroom', '11 однокомнатных'),
        L('4 ორ-საძინებლიანი', '4 two-bedroom', '4 двухкомнатных'),
        L('ბინების ჯამური რაოდენობა: 589', 'Total apartments: 589', 'Всего квартир: 589'),
      ]),
      row(ceiling, [L('2,93 მეტრი', '2,93 m', '2,93 м')]),
      row(lifts, [L('2 სატვირთო, 3 სამგზავრო', '2 goods lifts, 3 passenger lifts', '2 грузовых, 3 пассажирских')]),
      row(stairs, [two]),
    ]),
    group(facade, [
      row(pedestal, [terracotta]),
      row(residentialFacade, [fibre]),
      row(L('ფასადის მასალების აღწერა', 'Facade materials', 'Описание материалов фасада'), [
        L(
          'ვენტილირებადი ფასადი: ფასადის არქიტექტურული გადაწყვეტა დაფუძნებულია თანამედროვე, მინიმალისტურ ესთეტიკაზე, სადაც ძირითად მოსაპირკეთებელ მასალად გამოყენებულია ღია ტონალობის ვენტილირებადი ფიბროცემენტის ფილები. აღნიშნული სისტემა უზრუნველყოფს როგორც შენობის ვიზუალურ სისუფთავესა და ელეგანტურობას, ასევე მაღალი ხარისხის თბო და ტენმედეგობას, გამძლეობასა და მარტივ ექსპლუატაციას.',
          'Ventilated facade: the architecture uses a contemporary, minimal look, clad mainly in light ventilated fibre-cement panels. The system keeps the building visually clean and provides thermal and moisture resistance, durability, and straightforward upkeep.',
          'Вентилируемый фасад: архитектурное решение современное и минималистичное, основная облицовка — светлые вентилируемые фиброцементные плиты. Система даёт визуальную чистоту, тепло- и влагостойкость, долговечность и простой уход.',
        ),
        L(
          'დეკორატიული ლესვა: აივნების შიდა სიბრტყეები გადაწყვეტილია დეკორატიული ლესვა/ღებვით, რაც საერთო კომპოზიციაში ქმნის თბილ და მყუდრო ატმოსფეროს და უსვამს ხაზს პასტელური ფერის ძირითად ფასადს. მასალებისა და ფერთა შეხამება შენობას ანიჭებს თანამედროვე, თუმცა ვიზუალურად თბილ იერსახეს.',
          'Decorative plaster: the inner faces of the balconies are finished in decorative plaster and paint. That gives the composition a warm tone and sets off the pastel main facade. The materials and colours make the building contemporary and visually warm.',
          'Декоративная штукатурка: внутренние плоскости балконов решены декоративной штукатуркой и окраской. В общей композиции это даёт тёплую атмосферу и подчёркивает пастельный основной фасад. Сочетание материалов и цветов делает здание современным и визуально тёплым.',
        ),
        L(
          'აივნების მოჯარი ამოყვანილია ბლოკით, რაც აივანზე პრივატულობის და დაცულობის შეგრძნებას ზრდის. მთლიანობაში, ფასადის მასალები და ფერთა პალიტრა ქმნის თანამედროვე, დახვეწილ და ურბანულ გარემოსთან ჰარმონიულად ინტეგრირებულ არქიტექტურულ სახეს.',
          'The balcony parapet is built up in blockwork, which increases the sense of privacy and shelter on the balcony. Overall, the facade materials and colours give a contemporary, refined appearance that sits with the urban setting.',
          'Парапет балконов поднят блочной кладкой, что усиливает ощущение приватности и защищённости. В целом материалы и палитра фасада создают современный, сдержанный облик, согласованный с городской средой.',
        ),
      ]),
    ]),
    group(amenities, [
      row(courtyard, [L('9750 კვ.მ', '9750 sq.m', '9750 кв. м')]),
      row(L('კეთილმოწყობილი ტერასა (II ფაზა)', 'Landscaped terrace (phase II)', 'Благоустроенная терраса (фаза II)'), [
        L('5935 კვ.მ, ნიშნული: მე-5 სართული', '5935 sq.m, level: 5th floor', '5935 кв. м, отметка: 5-й этаж'),
      ]),
      row(padel, [two]),
      row(L('ფეხბურთისა და კალათბურთის მოედანი ეზოში', 'Football and basketball court in the courtyard', 'Футбольная и баскетбольная площадка во дворе'), [S('1')]),
      row(pool, [phaseII]),
      row(food, [phaseII]),
    ]),
    group(transport, [
      row(metro, [metro2]),
      row(bus, [bus5]),
    ]),
  ],
};

export function factLine(line, lang) {
  return line[lang] || line.ka;
}
