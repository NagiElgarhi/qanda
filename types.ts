
export enum QuestionType {
  MCQ = 'MCQ',
  TRUE_FALSE = 'TRUE_FALSE',
  SHORT_ANSWER = 'SHORT_ANSWER'
}

export interface Question {
  id: number;
  type: QuestionType;
  question: string;
  options?: string[];
  correctAnswer: string;
  explanation: string;
}

export interface QuizState {
  questions: Question[];
  userAnswers: Record<number, string>;
  submittedQuestions: number[]; // مصفوفة تحتوي على معرفات الأسئلة التي تم تصحيحها
  score: number;
}

export interface PDFData {
  text: string;
  fileName: string;
}
