// Name pools for generated squads, keyed by nationality.
const P = (first, last) => ({ first: first.split(" "), last: last.split(" ") });

export const NAME_POOLS = {
  England: P(
    "Jack Harry Charlie George Oliver Alfie Jacob Thomas Joe James Ben Sam Callum Kieran Lewis Ryan Connor Jordan Tom Max Luke Dan Mason Reece Kyle Louis Ethan Josh Liam Harvey",
    "Smith Jones Taylor Brown Wilson Evans Walker Wright Robinson Thompson Hughes Edwards Green Hall Wood Harris Clarke Jackson Turner Cooper Hill Ward Morris Moore Baker Lee King Bennett Webb Fletcher Barnes Palmer Mills Foster Hayes Holmes Marsh Shaw Watts Doyle",
  ),
  Spain: P(
    "Alejandro Pablo Hugo Álvaro Daniel Adrián Mario Javier Sergio Iker Diego Marcos Raúl Carlos Rubén Íñigo Jorge Víctor Unai Aitor Borja Gonzalo Nacho Óscar Pedro Dani Asier Mikel Rodrigo Iván",
    "García Fernández González Rodríguez López Martínez Sánchez Pérez Gómez Martín Jiménez Ruiz Hernández Díaz Moreno Muñoz Álvarez Romero Alonso Gutiérrez Navarro Torres Domínguez Vázquez Ramos Gil Serrano Molina Castro Ortega Rubio Marín Sanz Iglesias Medina Garrido Cortés Castillo Lozano Guerrero",
  ),
  Germany: P(
    "Lukas Leon Finn Jonas Paul Felix Elias Luca Noah Ben Tim Niklas Jan Julian Moritz Florian Tobias Kevin Max Marvin Dennis Robin Jannik Philipp Nico Lennart Fabian Malte Sebastian Dominik",
    "Müller Schmidt Schneider Fischer Weber Meyer Wagner Becker Schulz Hoffmann Koch Richter Klein Wolf Schröder Neumann Schwarz Braun Zimmermann Krüger Hartmann Lange Werner Krause Lehmann Köhler Herrmann Walter Kaiser Fuchs Peters Möller Vogel Jung Hahn Keller Frank Berger Roth Beck",
  ),
  France: P(
    "Lucas Hugo Louis Gabriel Arthur Jules Adam Raphaël Nathan Théo Maxime Enzo Clément Antoine Mathis Baptiste Kylian Yanis Ilyes Moussa Mamadou Romain Quentin Florian Bastien Alexis Thomas Noah Axel Rayan",
    "Martin Bernard Dubois Thomas Robert Richard Petit Durand Leroy Moreau Simon Laurent Lefebvre Michel Garcia David Bertrand Roux Vincent Fournier Morel Girard André Lefèvre Mercier Dupont Lambert Bonnet François Martinez Diallo Traoré Camara Koné Sylla Cissé Mendy Touré Ba Fofana",
  ),
  Italy: P(
    "Francesco Alessandro Lorenzo Leonardo Mattia Andrea Gabriele Riccardo Tommaso Edoardo Matteo Giuseppe Antonio Federico Marco Luca Simone Davide Stefano Nicolò Pietro Christian Daniele Filippo Samuele Emanuele Alberto Fabio Giovanni Paolo",
    "Rossi Russo Ferrari Esposito Bianchi Romano Colombo Ricci Marino Greco Bruno Gallo Conti Deluca Mancini Costa Giordano Rizzo Lombardi Moretti Barbieri Fontana Santoro Mariani Rinaldi Caruso Ferrara Galli Martini Leone Longo Gentile Martinelli Vitale Lombardo Serra Coppola Desantis Dangelo Marchetti",
  ),
  Brazil: P(
    "João Pedro Gabriel Lucas Matheus Gustavo Rafael Felipe Bruno Thiago Vinícius Caio Igor Diego Rodrigo Leandro Wesley Everton Marcos Douglas Júnior Kauã Davi Arthur Renan Murilo Luan Danilo Willian Talles",
    "Silva Santos Oliveira Souza Rodrigues Ferreira Alves Pereira Lima Gomes Costa Ribeiro Martins Carvalho Almeida Lopes Soares Fernandes Vieira Barbosa Rocha Dias Nascimento Andrade Moreira Nunes Marques Machado Mendes Freitas Cardoso Ramos Gonçalves Santana Teixeira",
  ),
  Argentina: P(
    "Santiago Mateo Benjamín Thiago Joaquín Tomás Lautaro Facundo Nicolás Franco Gonzalo Agustín Matías Ezequiel Leandro Maximiliano Lucas Valentín Emiliano Julián Bruno Ignacio Federico Rodrigo Cristian Alan Gastón Marcos Enzo Germán",
    "González Rodríguez Gómez Fernández López Díaz Martínez Pérez Romero Sosa Álvarez Torres Ruiz Ramírez Flores Benítez Acosta Medina Herrera Suárez Aguirre Giménez Gutiérrez Pereyra Rojas Molina Castro Ortiz Silva Núñez Luna Juárez Cabrera Ríos Ferreyra Godoy Morales Domínguez Moreno Peralta",
  ),
  Japan: P(
    "Haruto Sota Yuto Riku Kaito Ren Hayato Daiki Kenta Takumi Shota Yuki Ryo Kota Sho Hiroki Naoki Tatsuya Kazuki Yusuke Takuma Keisuke Shinji Ryota Kaoru Ritsu Daichi Koki Junya Wataru",
    "Sato Suzuki Takahashi Tanaka Watanabe Ito Yamamoto Nakamura Kobayashi Kato Yoshida Yamada Sasaki Yamaguchi Matsumoto Inoue Kimura Hayashi Shimizu Yamazaki Mori Abe Ikeda Hashimoto Ishikawa Ogawa Okada Goto Hasegawa Murakami Kondo Ishii Sakamoto Endo Aoki Fujii Nishimura Fukuda Ota Miura",
  ),
  Netherlands: P(
    "Daan Sem Lucas Levi Finn Milan Jesse Thijs Bram Luuk Ruben Stijn Joey Tim Niels Sven Jasper Mats Jens Koen Wout Teun Rick Bart Jeroen Kevin Joris Dirk Gijs Sander",
    "Jansen Visser Smit Meijer Mulder Bos Vos Peters Hendriks Dekker Brouwer Dijkstra Smits Kok Jacobs Vermeulen Bakker Janssen Koster Prins Huisman Willems Postma Kuiper Veenstra Kramer Schouten Wouters Hoekstra Timmermans",
  ),
  Scotland: P(
    "Callum Lewis Ross Scott Craig Euan Fraser Jamie Kieran Ryan Liam Ben Cameron Dylan Lewis Aaron Josh Kyle Connor Sean",
    "Smith Brown Wilson Campbell Stewart Thomson Robertson Anderson MacDonald Scott Reid Murray Taylor Clark Ross Watson Morrison Paterson Young Mitchell Fraser McKenzie Hamilton Graham Henderson",
  ),
  "United States": P(
    "Tyler Brandon Austin Cody Zach Chase Logan Hunter Mason Caleb Dylan Ethan Jake Nathan Owen Cole Trey Miles Andre Diego",
    "Johnson Williams Miller Davis Garcia Wilson Moore Taylor Anderson Thomas Jackson White Harris Martin Thompson Robinson Clark Lewis Walker Allen Young Hernandez King Wright Lopez Hill Scott Green Adams Baker",
  ),
};

Object.assign(NAME_POOLS, {
  Portugal: P(
    "João Tiago Diogo Rúben Nuno Gonçalo Rafael Bruno André Francisco Pedro Ricardo Vasco Duarte Rodrigo Miguel Hugo Fábio Samuel Afonso Martim Tomás Gil Leandro Renato Filipe Bernardo Vitinha Guilherme Henrique",
    "Silva Santos Ferreira Pereira Oliveira Costa Rodrigues Martins Jesus Sousa Fernandes Gonçalves Gomes Lopes Marques Alves Almeida Ribeiro Pinto Carvalho Teixeira Moreira Correia Mendes Nunes Soares Vieira Monteiro Cardoso Rocha Neves Coelho Cruz Cunha Pires Ramos Reis Simões Antunes Matos",
  ),
  Turkey: P(
    "Emre Burak Mert Can Arda Kerem Yusuf Ömer Hakan Cengiz Ozan Berkay Enes Furkan Oğuz Salih Uğur Kaan Barış Eren Doğukan Abdülkerim İrfan Semih Taylan Cenk Okay Halil Orkun Efe",
    "Yılmaz Kaya Demir Şahin Çelik Yıldız Yıldırım Öztürk Aydın Özdemir Arslan Doğan Kılıç Aslan Çetin Kara Koç Kurt Özkan Şimşek Polat Erdoğan Güler Aktaş Akın Tekin Korkmaz Uysal Bulut Tosun Ünal Avcı Bozkurt Keskin Erkin",
  ),
  "Korea Republic": P(
    "Min-jae Heung-min Kang-in Hee-chan Jae-sung Gue-sung Woo-yeong Seung-ho In-beom Jin-su Young-gwon Seung-gyu Hyun-woo Tae-hwan Jun-ho Dong-jun Ji-sung Sang-ho Chang-hoon Ki-hyuk",
    "Kim Lee Park Choi Jung Kang Cho Yoon Jang Lim Han Oh Seo Shin Kwon Hwang Ahn Song Jeon Hong Yoo Ko Moon Yang Son Bae Baek Heo Nam Noh",
  ),
  "Saudi Arabia": P(
    "Salem Firas Saud Mohammed Abdulrahman Nawaf Hassan Saleh Yasser Sultan Ali Fahad Abdullah Riyadh Hattan Ayman Musab Nasser Faisal Turki Majed Khalid Ziyad Hamad Talal",
    "Al-Shehri Al-Faraj Al-Malki Al-Amri Al-Hassan Al-Yami Al-Ghamdi Al-Harbi Al-Mutairi Al-Qahtani Al-Otaibi",
  ),
  Morocco: P(
    "Achraf Hakim Youssef Sofyan Azzedine Nayef Bilal Abdelhamid Romain Selim Amine Ilias Ayoub Zakaria Hamza Anass Ismael Soufiane Oussama Mehdi Yassine Adel Karim Rachid Brahim",
    "Idrissi Amrani Benali Bennani Tazi Alaoui Chakir Ouahbi Berrada Lahlou Tahiri Sefrioui Bensouda Kettani Fassi Chraibi Naciri Squalli Bouazza Haddad Mansouri Ouali Jebli Rami Zaki",
  ),
  Nigeria: P(
    "Victor Samuel Ademola Alex Wilfred Kelechi Calvin Moses Joe William Bright Ola Frank Taiwo Chidera Zaidu Raphael Kenneth Terem Paul Semi Nathan Tolu Fisayo Ahmed",
    "Okafor Adeyemi Eze Okonkwo Nwankwo Ogunleye Balogun Afolabi Adebayo Chukwu Obi Onyeka Okoye Simon Sadiq",
  ),
  Senegal: P(
    "Sadio Kalidou Idrissa Ismaïla Cheikhou Pape Abdou Moussa Lamine Boulaye Krépin Nampalys Iliman Habib Youssouf Formose Nicolas Bamba Famara Mamadou Ibrahima Alioune Ousmane Assane",
    "Diallo Diop Ndiaye Sarr Fall Gueye Sow Ba Cissé Mendy Seck Diatta Faye Niang Dieng Camara Sané Badji Thiam Wade Ciss Touré Sy",
  ),
  Croatia: P(
    "Luka Ivan Mateo Josip Marko Ante Mario Domagoj Nikola Duje Borna Lovro Petar Martin Bruno Dominik Toni Kristijan Igor Andrej Marcelo Šime Mislav Matija Filip",
    "Horvat Kovačević Babić Marić Jurić Novak Kovačić Knežević Vuković Marković Petrović Matić Tomić Pavlović Perić Šimić Radić Bošnjak",
  ),
  Poland: P(
    "Jakub Kamil Piotr Mateusz Bartosz Krzysztof Łukasz Michał Paweł Tomasz Sebastian Przemysław Jan Karol Adam Marcin Dawid Patryk Szymon Wojciech Kacper Filip Nicola Arkadiusz Damian",
    "Nowak Kowalski Wiśniewski Wójcik Kowalczyk Kamiński Lewandowski Zieliński Szymański Woźniak Dąbrowski Kozłowski Jankowski Mazur Kwiatkowski Krawczyk Piotrowski Grabowski Nowakowski Pawłowski Michalski Nowicki Adamczyk Dudek Zając Wieczorek Jabłoński Majewski Olszewski Stępień",
  ),
  Denmark: P(
    "Mikkel Rasmus Kasper Christian Andreas Jonas Mathias Frederik Emil Simon Victor Jesper Joachim Anders Morten Thomas Martin Nicolai Lucas Oliver Mads Jens Pierre Jannik Gustav",
    "Nielsen Jensen Hansen Pedersen Andersen Christensen Larsen Sørensen Rasmussen Jørgensen Petersen Madsen Kristensen Olsen Thomsen Poulsen Johansen Møller Mortensen Knudsen Jakobsen Mikkelsen Lauridsen Holm",
  ),
  Sweden: P(
    "Erik Lars Anders Johan Viktor Alexander Emil Oscar Gustav Isak Dejan Ludwig Jesper Mattias Robin Hugo Albin Filip Kristoffer Sebastian Jens Ken Pontus Samuel Linus",
    "Andersson Johansson Karlsson Nilsson Eriksson Larsson Olsson Persson Svensson Gustafsson Pettersson Jonsson Jansson Hansson Bengtsson Jönsson Lindberg Jakobsson Magnusson Lindström Lindqvist Lindgren Berg Axelsson Bergström Lundberg Lind Lundgren Mattsson Berglund",
  ),
  Norway: P(
    "Martin Erling Kristian Sander Alexander Ola Fredrik Morten Jørgen Leo Patrick Antonio Oscar Aron Julian Andreas Marius Mathias Jonas Henrik Tobias Ruben Kristoffer Fredrik Ole",
    "Hansen Johansen Olsen Larsen Andersen Pedersen Nilsen Kristiansen Jensen Karlsen Johnsen Pettersen Eriksen Berg Haugen Hagen Johannessen Andreassen Jacobsen Dahl Jørgensen Halvorsen Henriksen Lund Sørensen Strand Moen",
  ),
  Serbia: P(
    "Dušan Aleksandar Nemanja Sergej Filip Luka Strahinja Nikola Lazar Andrija Uroš Miloš Vanja Saša Veljko Stefan Darko Ivan Marko Srđan Mihailo Vladimir Milan Dejan Ognjen",
    "Jovanović Petrović Nikolić Marković Đorđević Stojanović Ilić Stanković Pavlović Milošević Popović Lukić Živković Babić Mladenović Ilić Pavlović",
  ),
  Greece: P(
    "Giorgos Dimitris Konstantinos Nikos Vangelis Kostas Christos Anastasios Thanasis Panagiotis Andreas Fotis Petros Lazaros Manolis Sotiris Stelios Vasilis Tasos Kyriakos",
    "Papadopoulos Pappas Georgiou Nikolaidis Oikonomou Karagiannis Vasileiou Ioannou Makris Konstantinou Papanikolaou Athanasiou Christodoulou Dimitriou Antoniou",
  ),
  Ukraine: P(
    "Oleksandr Andriy Mykola Vitaliy Serhiy Ruslan Taras Mykhailo Artem Illia Heorhiy Viktor Roman Bohdan Yevhen Dmytro Anatoliy Oleh Yaroslav Volodymyr",
    "Shevchenko Kovalenko Bondarenko Tkachenko Kravchenko Boyko Melnyk Oliynyk Lysenko Moroz Petrenko Savchenko Marchenko Rudenko",
  ),
  Czechia: P(
    "Tomáš Jan Petr Jakub Lukáš Martin David Ondřej Adam Vladimír Pavel Patrik Michal Matěj Václav Antonín Ladislav Filip Marek Josef",
    "Novák Svoboda Novotný Dvořák Černý Procházka Kučera Veselý Horák Němec Pokorný Marek Pospíšil Hájek Král Jelínek Růžička Beneš Fiala Sedláček Staněk",
  ),
  China: P(
    "Wei Lei Hao Jun Bin Tao Peng Yang Jian Xin Long Chen Yu Kai Ming Feng Zhi Hong Rui Jie",
    "Wang Li Zhang Liu Chen Yang Huang Zhao Wu Zhou Xu Sun Ma Zhu Hu Guo He Gao Lin Luo Zheng Liang Xie Song Tang",
  ),
  Ireland: P(
    "Seán Conor Cian Darragh Liam Jack Jamie Evan Adam Callum Troy Nathan Shane Robbie Aaron Dara Mark Andrew Josh Kevin",
    "Murphy Kelly O'Sullivan Walsh O'Brien Byrne Ryan O'Connor O'Neill Reilly Doyle McCarthy Gallagher Doherty Kennedy Lynch Murray Quinn Moore McLoughlin Brady Duffy Collins",
  ),
});

// Which pool a nationality draws from
const POOL_ALIAS = {
  Wales: "England", "Northern Ireland": "Scotland", "Republic of Ireland": "Ireland", Canada: "United States", USA: "United States", Australia: "England", "New Zealand": "England", Jamaica: "England",
  Belgium: "Netherlands", Austria: "Germany", Switzerland: "Germany", Luxembourg: "France",
  Uruguay: "Argentina", Colombia: "Argentina", Chile: "Argentina", Paraguay: "Argentina", Mexico: "Spain", Ecuador: "Argentina", Venezuela: "Argentina", Peru: "Argentina", Bolivia: "Argentina", "Costa Rica": "Spain", Honduras: "Spain",
  "South Korea": "Korea Republic", Korea: "Korea Republic", "Korea DPR": "Korea Republic", "Czech Republic": "Czechia", Slovakia: "Czechia",
  Algeria: "Morocco", Tunisia: "Morocco", Egypt: "Saudi Arabia", Qatar: "Saudi Arabia", "United Arab Emirates": "Saudi Arabia", Iraq: "Saudi Arabia", Jordan: "Saudi Arabia", Syria: "Saudi Arabia", Iran: "Saudi Arabia",
  Ghana: "Nigeria", Cameroon: "Senegal", "Côte d'Ivoire": "Senegal", "Ivory Coast": "Senegal", Mali: "Senegal", Guinea: "Senegal", "Burkina Faso": "Senegal", Gambia: "Senegal", "DR Congo": "Senegal", Congo: "Senegal", Gabon: "Senegal", Togo: "Senegal", Benin: "Senegal",
  "South Africa": "Nigeria", Kenya: "Nigeria", Zambia: "Nigeria", Zimbabwe: "Nigeria", Angola: "Portugal", "Cape Verde": "Portugal", "Guinea-Bissau": "Portugal", Mozambique: "Portugal",
  Bosnia: "Croatia", "Bosnia and Herzegovina": "Croatia", Slovenia: "Croatia", Montenegro: "Serbia", "North Macedonia": "Serbia", Kosovo: "Serbia", Albania: "Serbia", Bulgaria: "Serbia",
  Iceland: "Norway", Finland: "Sweden", Russia: "Ukraine", Belarus: "Ukraine", Georgia: "Ukraine", Armenia: "Ukraine", Azerbaijan: "Turkey", Kazakhstan: "Ukraine", Romania: "Serbia", Hungary: "Czechia", Cyprus: "Greece",
  "China PR": "China", India: "England", "Türkiye": "Turkey", "Congo DR": "Senegal", "Cabo Verde": "Portugal", Suriname: "Netherlands", Curaçao: "Netherlands",
};

const GENERIC = NAME_POOLS.England;

export const poolFor = (nationality) => NAME_POOLS[nationality] || NAME_POOLS[POOL_ALIAS[nationality]] || GENERIC;

/** Pool for names when the nationality isn't known: a blend of the big footballing nations. */
export const MIXED_POOL = (() => {
  const keys = ["England", "Spain", "France", "Germany", "Italy", "Brazil", "Netherlands", "Portugal", "Argentina"];
  return {
    first: [...new Set(keys.flatMap((k) => NAME_POOLS[k].first))],
    last: [...new Set(keys.flatMap((k) => NAME_POOLS[k].last))],
  };
})();
