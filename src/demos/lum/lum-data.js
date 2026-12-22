// Real questions and answers from Lumen AI Notes: Part 1, Chapter 7, "Interview Workbook and Part 1 Capstone"
// (notes/part-01-foundations/07-interview-workbook.md). Questions are word for word; answers are its opening sentences. n is the question number.
// The section of that chapter the six cards come from ("3. Level 1 — Rapid foundation questions").
export const TOPIC = "Rapid foundation questions";
export const LESSON = "Part 1, Interview Workbook";
export const DECK = [
  {
    n: 15,
    q: "Why can accuracy fail on imbalanced data?",
    a: "With 1% positives, always predicting negative is 99% accurate but detects none.",
  },
  {
    n: 9,
    q: "What is data leakage?",
    a: "Information unavailable or illegitimate for the intended prediction enters features/training/evaluation, producing optimistic offline performance.",
  },
  {
    n: 10,
    q: "Why use a temporal split?",
    a: "If deployment predicts later events, training on the past and testing on the future better simulates data freshness, drift, and availability.",
  },
  {
    n: 4,
    q: "Feature versus label?",
    a: "Features are inputs legitimately available at prediction time. The label is an observed encoding of the desired target.",
  },
  {
    n: 12,
    q: "Bias versus variance?",
    a: "Statistical bias is systematic error of the average learned function relative to the true relationship; variance is sensitivity to which training sample was drawn.",
  },
  {
    n: 5,
    q: "Training versus inference?",
    a: "Training estimates parameters using data and an objective. Inference applies the fitted artifact to new inputs.",
  },
];
// The 24 questions of the simulated deck, in course order. Which are easy or hard is assumed for the simulation.
export const ALL = [
  "AI versus ML versus deep learning?",
  "Parameter versus hyperparameter?",
  "Feature versus label?",
  "Training versus inference?",
  "Loss versus evaluation metric?",
  "Metric versus product KPI versus guardrail?",
  "Why have train, validation, and test sets?",
  "What is data leakage?",
  "Why use a temporal split?",
  "Overfitting versus underfitting?",
  "Bias versus variance?",
  "What is regularization?",
  "Why can accuracy fail on imbalanced data?",
  "ROC-AUC versus PR-AUC?",
  "What is calibration?",
  "Shadow versus canary versus A/B test?",
  "What should an ML production system monitor?",
  "The fraud model has high ROC-AUC but catches little fraud. Why?",
  "Should sensitive attributes be removed from training?",
  "When is a simple model better than a deep model?",
  "How do you select a classification threshold?",
  "More training data arrived. Should you retrain immediately?",
  "Users complain even though average quality is stable. What next?",
  "When can human review make training data worse?",
];
