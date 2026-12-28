// Real exam answers and what was made of them. Nothing in this file is made up.
//
// Answers and grades: Short Answer Feedback, communication networks, by Filighera, Parihar, Steuer, Meuser and Ochs
// (ACL 2022, https://aclanthology.org/2022.acl-long.587), CC BY 4.0, data revision 9358d6f0. The answers are
// unchanged. The questions are reworded, and a grade is given as a share of the question's highest score. The authors do
// not endorse this page.
//
// Wording of the questions, points (written by an AI reader, checked by no person) and marks:
// https://github.com/Aman4563/said-and-heard, run 51662440922. "words" is the length that was compared, and "mark" is
// what the tuned model nli-xsmall-tuned gave. "found" lists the points it counted as covered, each with the place of the
// passage that it went by. All of it comes from the open questions. The locked ones were not read.
//
// How the answers were picked, before any mark was looked at: the three ranked questions with the shortest answers (by
// their median), and for each grade that people gave there, the answer whose ID sorts lowest. They stand in the order of
// their IDs. The set with the fewest words to read comes at the start.
export const SETS = [
  {
    of: 92,
    ask: "What is the problem with Distributed Queue Dual Buses?",
    rule: "Both of these",
    points: [
      "Stations do not have equal chances when reserving the right to send.",
      "Whether a station has an advantage or a disadvantage depends on its position on the bus.",
    ],
    answers: [
      {
        id: "017e9807",
        grade: 1,
        words: 39,
        mark: 1,
        text: "The problem concerns fairness. Because each node reserves on one of the busses and sends on the other one, it highly depends on which position the node is located, because that influences how much/often it can reserve sth.",
        found: [[0, 0, 187], [1, 0, 187]],
      },
      {
        id: "109083c2",
        grade: 0.5,
        words: 21,
        mark: 0,
        text: "It is about the Problem, how can it be fair that  everybody gets the same possibility to Access to the data.",
        found: [],
      },
      {
        id: "45501344",
        grade: 0,
        words: 30,
        mark: 0,
        text: "It works with high-power in order to work very performant with a high amount of data.\nProblem is that it is not that good, when there is less data.",
        found: [],
      },
      {
        id: "47ab6b68",
        grade: 0.75,
        words: 40,
        mark: 1,
        text: "Distributed Queue Dual Buses has the problem of fairness. A station has to reserve on one bus and send on the other. In some situations stations have advantages and disadvantages. There is no fair allocation of the bandwidth between stations.",
        found: [[0, 90, 241], [1, 0, 188]],
      },
    ],
  },
  {
    of: 92,
    ask: "What is frame bursting? Give one advantage and one disadvantage compared with carrier extension.",
    rule: "What it is, the advantage and one of the two disadvantages",
    points: [
      "Frame bursting sends several frames one after another in a single transmission.",
      "During a burst, the sender does not release control of the channel.",
      "Frame bursting is more efficient than carrier extension, because frames are not filled up with useless data.",
      "Frame bursting needs several frames to be waiting for transmission.",
      "In frame bursting, frames are buffered and therefore delayed.",
    ],
    answers: [
      {
        id: "045ff152",
        grade: 1,
        words: 27,
        mark: 0.5,
        text: "Frame bursting: allows sender to transmit concatenated sequence of multiple frames in a single transmission\n\nAdvantage: more efficient than carrier extension\n\nDisadvantage: needs frames waiting for transmission",
        found: [[0, 0, 210], [3, 0, 210], [4, 0, 210]],
      },
      {
        id: "468b5f91",
        grade: 0.5,
        words: 32,
        mark: 0.8333,
        text: "Frame bursting is a feature for the IEEE 802.3z standard.\nAdvantage: better efficiency\nDisadvantage: station has to wait for enough data to send so frames need to wait (n-to-n delay)",
        found: [[0, 0, 181], [2, 0, 181], [3, 0, 181], [4, 0, 181]],
      },
      {
        id: "4704347a",
        grade: 0.75,
        words: 32,
        mark: 0.8333,
        text: "Frame bursting allows the sender to send a concatenated sequence of multiple frames in a single transmission. The efficiency is higher compared too carrier extension because the package length stays the same.",
        found: [[0, 0, 207], [2, 0, 207], [3, 0, 95]],
      },
      {
        id: "5c2492df",
        grade: 0.25,
        words: 16,
        mark: 0,
        text: "A Communication protocol feature that alter transmission characteristics\n\nadv. Faster thoughput\ndis. no relinglishing of medium",
        found: [],
      },
      {
        id: "c7b6d01a",
        grade: 0,
        words: 44,
        mark: 0.3333,
        text: "Frame bursting is  a Transmission technique which is used to increase the Transmission rate of data Frames in the data link layer.\nAdvantage:the number of collision chances is reduced.\nDisadvantage:Frame Bursting does not address the primary goal of reducing the header Overhead.",
        found: [[0, 0, 203], [1, 204, 278]],
      },
    ],
  },
  {
    of: 153,
    ask: "Assume you have a local network with three users who are all interconnected and have perfect clocks. The network is often congested, because the users generate more traffic than the links can carry. Which encoding technique should be used in this network to encode bitstreams? Give two reasons for your answer.",
    rule: "The encoding, and two of the three reasons",
    points: [
      "Binary encoding should be used.",
      "Binary encoding uses the bandwidth most efficiently.",
      "Because the clocks are perfect, the encoding does not have to provide self-clocking or clock recovery.",
      "Binary encoding is simple and cheap.",
    ],
    answers: [
      {
        id: "0404cf9b",
        grade: 0.6,
        words: 11,
        mark: 0.6,
        text: "Binary encoding. beacause it has a good utilization of the bandwidth.",
        found: [[0, 0, 68], [1, 0, 68]],
      },
      {
        id: "04909a8d",
        grade: 1,
        words: 53,
        mark: 1,
        text: "Binary encoding should be used.\n\n- As the users already have perfect clocks, we do not need any self-clocking feature.\n- The users are already generating more traffic than the link's capacities, so we should use the encoding that has the best utilization of the bandwidth, which is binary encoding (1bit per Baud)",
        found: [[0, 0, 91], [1, 92, 288], [2, 0, 197]],
      },
      {
        id: "06a81344",
        grade: 0.5,
        words: 50,
        mark: 1,
        text: "We can use Bit encoding - it has a good utilization of the bandwidth, and it can work because the users have perfect clocks. \nanother technique we can use is Manchester encoding - is it not sensitive to  מoise on the line and therefore can deal with more users using the line.",
        found: [[0, 81, 266], [1, 0, 182], [2, 81, 266]],
      },
      {
        id: "2c77bf61",
        grade: 0,
        words: 60,
        mark: 0,
        text: "The Sliding Window technique should be used in this scenario for these reasons:\n1) The network is often congested. The SW has better capability for dealing with that by better utilizing channels / generating more throughput.\n2) Its a small network of 3 users meaning that increasing complexity (buffer demand) does not scale that much, neutralizing one of the main drawbacks of SW",
        found: [],
      },
    ],
  },
];

// The ten questions whose answers could be ranked, with the published rank agreement of word count and of the tuned model
// with people. "all" holds every answer as [grade, words, mark], in the order of the answers' IDs.
export const TEST = [
  {
    name: "Clock encoding",
    words: 0.21742,
    model: 0.673285,
    // prettier-ignore
    all: [[0.6,11,0.6],[1,53,1],[1,104,1],[1,48,1],[0.5,50,1],[1,47,0.6],[1,58,1],[1,28,0.2],[1,54,0.6],[1,41,1],[1,30,1],[1,31,1],[1,40,0.6],[1,18,0.6],[1,32,1],[1,37,1],[1,74,1],[1,70,1],[1,40,1],[1,31,0.6],[1,39,1],[0,60,0],[0.6,36,0.6],[1,63,0.2],[1,41,1],[1,64,1],[1,44,1],[1,29,0.6],[1,34,0.6],[0,38,0],[1,50,1],[1,30,0.6],[1,45,1],[0,28,0],[1,48,1],[1,65,1],[1,90,1],[1,69,0.6],[1,43,1],[1,30,1],[0,45,0.2],[0,55,0.2],[1,58,1],[0.6,10,0.6],[1,66,0.6],[1,50,0.6],[1,27,0.2],[1,42,1],[0,23,0],[1,39,1],[1,63,1],[1,36,1],[1,41,1],[1,24,0.6],[1,82,1],[1,32,1],[0,3,0],[1,32,1],[1,50,1],[1,83,0.6],[1,85,1],[1,32,1],[1,48,0.6],[1,99,1],[1,40,0],[1,72,1],[1,56,1],[1,33,1],[1,15,1],[0,58,0.6],[1,53,1],[1,38,0.6],[1,42,1],[1,47,0.6],[1,20,1],[1,55,1],[1,60,1],[1,51,1],[1,41,0.6],[1,54,1],[0,26,0],[1,29,1],[1,46,1],[0.6,15,0.6],[0,206,0.2],[0,72,0],[0,34,0],[1,59,1],[1,32,1],[1,59,1],[1,30,0.2],[1,54,1],[1,37,1],[1,66,1],[1,43,1],[1,47,0.2],[1,44,1],[1,41,1],[1,39,1],[0,46,0],[1,47,1],[1,21,1],[1,24,1],[1,22,0.6],[1,60,1],[1,93,0.6],[1,47,1],[1,45,0.6],[0,35,0.2],[1,32,0.6],[1,47,1],[1,39,1],[1,38,1],[1,38,1],[1,58,0.6],[1,54,1],[0,2,0],[1,43,0.6],[0,27,0.2],[0,20,0],[1,83,1],[0,5,0],[1,44,1],[1,25,0.6],[1,37,1],[0,50,0],[1,36,0],[1,48,1],[1,67,1],[1,41,0.6],[1,48,1],[1,28,1],[1,70,0.6],[0,25,0],[0.6,42,0.2],[0.6,40,0.2],[1,46,1],[1,50,1],[1,96,1],[1,40,1],[1,36,1],[1,45,1],[1,24,1],[0,55,0.2],[0.6,23,0.6],[1,59,1],[1,134,1],[1,53,1],[1,26,1],[1,27,1],[1,55,1],[1,53,0.6],[1,38,1]],
  },
  {
    name: "Dual buses",
    words: 0.397355,
    model: 0.470098,
    // prettier-ignore
    all: [[1,39,1],[1,40,1],[1,122,1],[1,29,0.5],[0.5,21,0],[1,83,1],[1,99,1],[1,71,1],[1,113,1],[1,52,1],[0.5,26,0.5],[1,78,1],[0.5,54,1],[1,61,1],[1,53,1],[1,49,0.5],[1,78,1],[1,35,1],[1,42,0.5],[1,47,1],[1,45,1],[1,56,1],[0,30,0],[1,57,1],[0.75,40,1],[0.5,21,0.5],[1,48,0.5],[0.5,29,0.5],[1,44,1],[1,64,1],[1,37,1],[0.5,26,0],[1,48,1],[0,53,0.5],[1,23,1],[1,57,1],[1,25,1],[1,98,1],[1,27,1],[1,115,0.5],[1,25,0.5],[0.5,52,0.5],[1,62,1],[1,60,1],[0.5,29,0.5],[0,19,0.5],[1,62,1],[1,34,0.5],[1,37,0],[0.75,21,0.5],[1,101,1],[1,106,1],[1,68,1],[1,49,1],[1,59,1],[1,84,1],[1,43,0.5],[1,27,1],[1,47,0.5],[1,28,0.5],[1,66,0.5],[1,82,1],[1,35,1],[1,77,1],[1,75,1],[1,60,1],[1,110,0.5],[1,45,0],[1,64,1],[1,61,0.5],[1,59,1],[1,126,1],[1,36,0.5],[1,45,0.5],[1,25,0.5],[1,38,0.5],[1,55,1],[1,38,0.5],[1,58,1],[1,53,1],[1,49,1],[1,31,0.5],[1,147,1],[1,58,1],[0.5,49,0.5],[1,47,1],[1,42,1],[1,65,1],[1,34,1],[1,56,1],[1,56,1],[1,58,1]],
  },
  {
    name: "TCP phases",
    words: 0.27121,
    model: 0.352312,
    // prettier-ignore
    all: [[0.75,87,1],[0.75,108,1],[0.75,93,1],[0.25,53,0.8333],[0.75,79,1],[1,70,1],[0.75,98,1],[1,125,1],[0.75,107,1],[0.75,120,1],[0.75,90,1],[0.625,132,1],[0.75,130,1],[0.625,162,0.8333],[0.625,102,1],[0.75,100,0.6667],[0.75,82,1],[0.75,143,1],[0.625,114,0.8333],[0.5,144,1],[1,127,0.8333],[0.5,68,0.6667],[0.625,105,1],[0.625,99,1],[0.25,73,0.8333],[0.75,162,1],[0.75,144,1],[0.625,134,1],[0.5,87,1],[0.625,97,1],[0.625,90,1],[0.75,94,1],[1,88,1],[0.625,100,1],[0.75,55,1],[0.75,119,0.8333],[0.5,65,1],[0.75,98,1],[0.375,54,0.8333],[0.75,106,1],[0.625,142,1],[0.75,101,0.8333],[0.75,118,0.8333],[0.75,133,1],[0.75,100,0.8333],[0.875,105,1],[0.625,182,1],[0.75,82,1],[0.625,88,0.8333],[0.25,5,0.3333],[0.875,163,1],[0.5,89,0.8333],[0.75,100,1],[0.75,89,1],[0.875,162,1],[0.5,72,0.8333],[0.75,145,0.8333],[0.75,66,1],[0.75,74,1],[1,171,1],[1,77,1],[1,90,1],[0.75,123,1],[0.75,102,0.8333],[0.75,84,1],[1,79,1],[0.5,95,1],[0.25,29,1],[0.625,125,0.8333],[0.875,119,1],[0.625,126,1],[0.75,100,1],[0.75,64,0.8333],[0.375,65,1],[0.75,99,1],[1,175,1],[0.25,45,0.5],[1,77,1],[0.25,91,0.8333],[0.75,57,0.8333]],
  },
  {
    name: "TCP phases, reworded",
    words: 0.386719,
    model: 0.410402,
    // prettier-ignore
    all: [[1,66,0.7143],[0.75,67,1],[0.88,60,1],[0.75,52,1],[1,33,0.8571],[0.75,82,0.8571],[0.75,43,1],[1,125,1],[0.88,57,1],[0.75,91,1],[0.5,37,0.5714],[0.88,74,0.8571],[1,119,1],[0.63,83,0.7143],[0.88,104,1],[0.75,92,1],[0.25,8,0.2857],[0.88,63,1],[0.75,105,1],[0.88,78,1],[0.75,61,0.8571],[1,73,1],[0.63,65,1],[0.75,77,1],[1,90,1],[0.88,74,1],[0.88,127,1],[0.63,63,1],[0.88,50,1],[1,75,1],[1,92,1],[0.88,70,0.8571],[0.5,24,0.4286],[0.88,84,1],[0.75,58,1],[0.75,98,1],[0.88,82,1],[0.75,64,0.8571],[0.88,54,1],[0.88,126,1],[0.75,89,1],[0.63,49,0.7143],[0.63,56,0.8571],[0.88,93,1],[0.68,69,1],[0.75,54,1],[0.75,89,1],[0.88,73,1],[0.88,60,1],[0.88,62,1],[0.63,57,1],[0.25,30,0.5714],[1,67,1],[1,120,1],[1,175,1],[0.75,40,0.8571],[0.75,70,1],[0.75,74,0.8571],[0.88,89,1],[0.88,104,1],[0.88,73,1],[0.75,62,0.7143],[0.75,73,0.8571],[0.75,76,1],[0.88,135,1],[0.88,76,0.8571],[0.88,68,1],[0.5,39,1],[0.75,87,1],[0.88,104,1],[0.88,66,1],[0.88,73,1],[1,87,1],[0.88,108,1],[0.38,71,0.7143],[0.88,99,0.8571],[1,69,1],[1,110,1],[0.75,75,1],[0.88,84,1],[0.38,71,0.8571],[1,89,1],[0.88,81,1],[0.88,75,1],[0.75,65,0.7143],[1,77,0.8571],[0.88,79,1],[0.68,92,1],[0.88,100,0.8571],[0.75,94,0.7143],[0.25,11,0.4286],[0.88,47,0.8571],[0.88,88,1],[1,73,1],[0.75,85,1],[0.88,72,1],[0.88,73,1],[0.88,76,1],[0.75,59,0.7143],[0.5,54,0.7143],[0.75,74,0.7143],[0.88,118,0.8571],[0.88,49,1],[0.75,93,1],[0.75,61,0.7143],[0.88,74,0.8571],[0.75,133,1],[0.75,71,0.8571],[0.88,76,1],[1,77,1],[0.75,76,1]],
  },
  {
    name: "Mobile routing",
    words: 0.448484,
    model: 0.283315,
    // prettier-ignore
    all: [[1,143,1],[1,359,1],[0.75,62,1],[1,109,1],[0.75,95,1],[1,110,1],[1,213,1],[1,144,1],[1,110,1],[0.875,116,1],[0.75,94,1],[0.875,87,1],[0.25,31,1],[1,71,1],[1,41,1],[1,194,1],[1,105,1],[1,232,1],[1,144,1],[1,160,1],[0.75,62,1],[1,43,1],[1,123,1],[1,60,1],[0.875,137,1],[0.875,444,1],[1,145,1],[0.875,65,1],[0.5,37,1],[1,265,1],[1,155,1],[0.75,206,1],[1,43,1],[0.875,132,1],[1,133,1],[0.75,59,1],[0.875,99,1],[1,188,1],[0,26,0.5],[1,122,1],[0.875,69,1],[1,186,1],[0.5,20,0],[1,105,1],[0.5,106,1],[1,115,1],[1,134,1],[1,517,1],[1,102,1],[1,191,1],[0.5,38,1],[1,170,1],[0.875,152,1],[0.75,146,1],[1,164,1],[0.875,47,1],[1,183,1],[1,82,1],[0.875,131,1],[0.5,52,1],[0.5,58,1],[1,114,1],[0.875,120,1],[1,266,1],[0.875,77,1],[1,157,1],[0.875,164,1],[1,117,1],[1,123,1],[0.875,105,1],[1,78,1],[0.625,64,1],[1,47,1],[0.75,167,1],[0.875,152,1],[0.5,43,1],[1,61,1],[1,173,1],[1,120,1],[1,159,1],[0.875,95,1],[1,125,1]],
  },
  {
    name: "Link service classes",
    words: 0.378674,
    model: 0.553946,
    // prettier-ignore
    all: [[1,70,1],[1,95,1],[1,183,1],[1,113,1],[1,64,1],[1,67,1],[0,52,0.3333],[1,222,1],[1,134,1],[1,71,1],[1,74,1],[1,143,1],[0.75,133,1],[1,88,1],[1,45,1],[1,91,1],[1,217,1],[0.75,73,1],[1,85,1],[1,65,1],[1,225,1],[0.75,26,0.8333],[1,67,1],[1,203,1],[1,57,1],[1,158,1],[1,243,1],[1,226,1],[0.75,46,0.75],[0.75,56,0.9167],[1,139,1],[1,75,1],[1,109,1],[1,104,1],[1,309,1],[1,137,1],[1,156,1],[0.75,90,1],[1,133,1],[1,143,1],[1,278,1],[1,145,1],[1,148,1],[1,73,1],[1,80,0.75],[0.75,35,0.75],[1,85,0.9167],[1,82,0.9167],[1,61,1],[1,75,1],[0,63,1],[0.75,116,0.9167],[1,133,1],[1,73,1],[1,99,1],[1,74,1],[1,58,1],[1,194,1],[1,83,1],[1,117,1],[1,181,1],[1,46,0.8333],[1,66,0.8333],[1,240,1],[1,136,1],[1,149,1],[1,123,1],[1,227,1],[1,101,1],[1,74,1],[1,202,1],[1,67,1],[1,119,1],[1,97,1],[1,107,1],[1,82,0.9167],[1,128,1],[0,59,0.25],[1,241,1],[1,135,1],[1,61,1],[1,184,1],[0.75,33,0.4167],[1,68,1],[1,56,1],[1,80,1],[1,117,1],[1,30,0.8333],[1,102,1],[1,114,1],[1,78,1],[1,174,1],[1,100,1],[1,160,1],[1,120,1]],
  },
  {
    name: "Reverse path",
    words: 0.62249,
    model: 0.475372,
    // prettier-ignore
    all: [[1,284,1],[1,135,1],[0.9,166,1],[0.8,191,1],[0.2,71,0.3333],[0.5,63,0.6667],[0,114,0.6667],[1,130,0.8333],[1,394,1],[0.4,129,1],[0.8,210,1],[1,109,1],[0.6,115,0.6667],[0.8,112,0.6667],[0.2,63,0.5],[0.7,113,0.3333],[0.9,293,1],[0.4,68,0.6667],[0.8,215,1],[1,266,1],[1,245,1],[1,239,1],[1,155,1],[0.3,82,1],[1,189,1],[0.8,100,0.8333],[1,176,1],[1,385,1],[1,197,1],[1,173,0.8333],[0.8,172,1],[0.6,118,0.8333],[1,242,1],[0.8,114,1],[0.4,181,0.5],[0.8,75,1],[0.8,139,0.8333],[0.6,104,0.5],[1,127,0.8333],[1,216,1],[0.9,161,0.8333],[1,213,0.8333],[0.8,149,1],[0.6,137,0.6667],[0.6,135,0.5],[0.1,82,0.6667],[0.8,178,0.8333],[1,190,1],[0.4,103,0.8333],[0.8,328,1],[0,47,0.6667],[1,430,1],[0.8,224,0.8333],[0,35,0.1667],[0.4,75,1],[1,188,1],[0.6,188,0.8333],[0.6,190,0.8333],[1,181,0.5],[0.4,73,0.6667],[0.8,134,0.8333],[0.7,203,1],[1,224,0.8333],[0.8,234,0.5],[1,289,1],[0.8,164,0.6667],[1,154,1],[0.8,143,1],[0.9,114,0.8333],[0.7,134,0.5],[1,159,0.6667],[1,167,1],[1,185,0.8333],[1,84,0.5],[1,255,0.6667],[0.6,161,1],[0.9,220,0.5],[0.6,182,1],[0.6,184,0.6667],[0.8,105,1],[0.1,71,0.5],[0,38,0]],
  },
  {
    name: "Spanning trees",
    words: 0.353307,
    model: 0.577265,
    // prettier-ignore
    all: [[1,75,0.6667],[0.5,92,0.3333],[0.5,155,0.8333],[0.5,42,0.6667],[1,165,0.8333],[0.75,52,0.8333],[1,98,0.8333],[0.5,74,0.1667],[1,118,0.6667],[0.75,50,0.6667],[1,163,0.6667],[1,129,0.8333],[0,38,0.1667],[0.25,59,0.25],[0.5,85,0.3333],[0.5,96,1],[0.5,100,0.8333],[0.75,112,0.8333],[0.5,89,0.4167],[1,112,1],[0.5,72,0.5],[1,99,1],[0.5,100,0.8333],[0,32,0.1667],[1,92,0.8333],[0.5,25,0.5],[0.5,91,0.5],[0,41,0.5],[1,82,0.6667],[0,111,0.6667],[0.5,84,0.6667],[0.75,72,0.5833],[1,74,0.4167],[0.25,149,0.8333],[0.75,98,0.5833],[0.5,86,0.3333],[1,164,0.8333],[1,91,0.6667],[1,85,0.6667],[1,32,0.6667],[0.75,56,0.6667],[0.75,107,0.8333],[0.75,71,0.6667],[0.5,91,0.6667],[0.5,24,0.4167],[0.75,142,0.8333],[1,97,0.8333],[0.25,66,0.1667],[0.75,110,0.8333],[0.5,100,0.5],[1,59,0.8333],[0.5,84,0.3333],[0.5,38,0.1667],[0.5,198,0.8333],[0.75,70,0.6667],[0.75,81,0.8333],[0.75,45,0.8333],[0.75,174,1],[0.25,62,0.1667],[1,60,1],[0,40,0.4167],[0.75,146,0.8333],[1,188,1],[0.75,152,1],[0.75,90,1],[0.5,112,0.6667],[0.5,107,0.5],[0.5,90,0.5],[0.5,79,0.5833],[0.75,72,0.5],[1,121,0.6667],[0.5,54,0.1667],[0.75,105,1],[0.5,4,0.25],[1,112,0.6667],[1,106,0.8333],[0.75,63,1],[0.5,9,0.5],[1,124,0.8333],[0.75,64,0.8333],[1,83,0.8333],[0.25,35,0.5]],
  },
  {
    name: "Bridge table",
    words: 0.355259,
    model: 0.553425,
    // prettier-ignore
    all: [[0.75,179,0.75],[1,229,1],[0.75,136,1],[0.75,156,0.75],[0.75,130,0.5],[0.5,117,1],[0.5,69,0.5],[0.75,94,0.25],[0.75,108,0.75],[1,95,1],[0.5,192,1],[0,85,0.5],[1,108,1],[0.25,64,0.5],[0.5,100,1],[0.75,110,0.5],[1,184,1],[1,90,1],[0.75,134,0.75],[0.25,110,0.75],[0.75,141,0.75],[1,79,0.75],[0.75,128,0.75],[0.75,110,0.5],[0.75,108,0.5],[0.5,134,0.75],[0,85,0.5],[0.5,124,0.75],[0.75,77,0.75],[1,88,1],[0.5,85,0.5],[0.5,137,0.25],[0.5,158,0.75],[0.75,192,0.5],[0.25,70,0.5],[0.5,87,0.5],[0.75,113,0.75],[0.75,140,0.75],[0.25,52,0.25],[0.75,92,1],[0.5,142,0.75],[0.75,89,0.5],[0.5,83,0.75],[0.5,133,0.25],[1,152,0.75],[0.75,126,1],[0.75,79,0.75],[0.75,122,0.5],[0.75,126,0.75],[0.5,127,0.75],[0.5,60,0.5],[1,116,1],[0.75,108,1],[0.75,169,1],[0.25,74,0.25],[1,92,1],[0.75,99,0.75],[0.75,110,0.5],[0.75,149,0.75],[1,113,1],[0.75,84,1],[0.25,95,0.25],[0.75,180,0.75],[0.75,146,0.75],[0.5,80,0.5],[0.25,49,0.25],[1,109,1],[0,117,1],[0.75,106,0.75],[1,180,0.75],[0.75,240,1],[0.5,64,0.75],[0.75,84,0.75],[0.75,117,0.75],[0.75,115,1],[0.75,186,1],[1,141,0.75],[0,54,0.25],[1,126,1],[1,155,1]],
  },
  {
    name: "Frame bursting",
    words: 0.178133,
    model: 0.114452,
    // prettier-ignore
    all: [[1,27,0.5],[1,20,0.5],[1,61,1],[1,79,0.8333],[1,63,1],[1,40,0.8333],[1,115,1],[1,53,0.5],[1,60,0.8333],[1,64,1],[1,57,0.5],[1,148,1],[1,116,1],[1,53,1],[1,62,0.6667],[1,93,0.5],[1,58,1],[1,120,0.5],[1,67,1],[1,63,0.8333],[1,25,0.5],[1,170,0.6667],[1,30,0.5],[0.5,32,0.8333],[0.75,32,0.8333],[1,27,0.8333],[0.25,16,0],[1,43,1],[1,51,0.6667],[0.75,114,0.6667],[1,72,0.5],[0.75,92,0.8333],[1,36,0.6667],[1,138,1],[1,81,1],[1,65,0.5],[1,73,0.6667],[1,75,0.6667],[1,53,0.5],[1,88,0.6667],[1,67,0.6667],[1,44,0.8333],[1,51,0.5],[1,22,0.5],[1,159,1],[1,52,0.8333],[1,115,1],[1,54,0.5],[0.75,143,1],[1,128,1],[1,69,1],[1,103,0.8333],[0.75,42,0.8333],[1,32,0.5],[1,91,1],[1,173,1],[0.75,65,1],[1,21,0.5],[1,108,1],[1,51,0.8333],[0.5,33,0.8333],[0.5,76,0.6667],[1,111,1],[1,37,0.5],[1,72,0.5],[1,83,0.5],[1,247,1],[1,71,1],[1,60,0.6667],[1,92,1],[1,191,1],[1,38,0.5],[1,96,1],[1,35,0.6667],[0,44,0.3333],[1,62,0.5],[1,24,0.5],[1,103,0.6667],[1,56,0.5],[1,88,0.6667],[1,71,0.6667],[1,73,0.6667],[1,122,1],[1,174,1],[1,63,1],[1,102,0.6667],[1,73,1],[1,35,0.6667],[0.5,9,0],[0.75,57,0.5],[1,53,0.5],[1,22,0.5]],
  },
];

/** Mean rank agreement with people over the ten questions, the two on TCP counted as one. 1 is the same order. */
export const MEAN = { words: 0.364, model: 0.454 };
/** How far ahead of word count a model had to come, with an interval above zero. */
export const GOAL = 0.1;
/** Each model's lead over word count, with its 95% interval, in the order they were judged. */
export const MODELS = [
  { name: "nli-xsmall", lead: 0.049, low: -0.104, high: 0.208 },
  { name: "nli-small", lead: -0.024, low: -0.16, high: 0.112 },
  { name: "nli-xsmall-tuned", lead: 0.089, low: -0.054, high: 0.233 },
  { name: "nli-small-tuned", lead: 0.017, low: -0.119, high: 0.153 },
];
