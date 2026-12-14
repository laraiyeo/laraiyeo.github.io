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

const GENERIC = NAME_POOLS.England;

export const poolFor = (nationality) => NAME_POOLS[nationality] || GENERIC;
