
import { GoogleGenAI, Type } from "@google/genai";
import { Question, QuestionType } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export const getInteractiveContent = async (text: string): Promise<string> => {
  const response = await ai.models.generateContent({
    model: 'gemini-3-flash-preview',
    contents: `أنت وكيل تحويل رقمي فائق الدقة. قم بإعادة صياغة النص التالي المستخرج من صفحات PDF ليظهر كصفحة كتاب رقمية تفاعلية. 
    مهمتك الأساسية:
    1. انقل المادة العلمية كما هي حرفياً ولكن بتنسيق بصري مريح.
    2. **حرج جداً**: عند مرورك بأي سؤال في النص، قم بإدراج علامة مرجعية بجانب السؤال مباشرة على شكل "[سؤال-X]" حيث X هو رقم السؤال (مثال: [سؤال-1])، ليكون هذا الرابط جسراً للسؤال التفاعلي.
    3. اجعل العناوين بارزة والفقرات منظمة.\n\nالنص المستخرج:\n${text.substring(0, 15000)}`,
  });
  return response.text || 'عذراً، لم نتمكن من معالجة محتوى الصفحة.';
};

export const extractExistingQuestions = async (text: string): Promise<Question[]> => {
  const response = await ai.models.generateContent({
    model: 'gemini-3-flash-preview',
    contents: `أنت خبير في استخراج البيانات التعليمية. مهمتك هي استخراج **كل سؤال فردي** ورد في النص التالي حرفياً وبلا استثناء.
    
    التعليمات:
    1. استخرج الأسئلة (اختيار من متعدد، صواب وخطأ، أسئلة مقالية).
    2. يجب أن يتطابق رقم الـ "id" مع الترتيب الذي تظهر به الأسئلة في النص (السؤال الأول يأخذ id: 1).
    3. بالنسبة للأسئلة المقالية SHORT_ANSWER، ضع الإجابة النموذجية في حقل correctAnswer.
    4. قم بتحديد الإجابة الصحيحة وكتابة شرح تعليمي "لماذا هذه الإجابة صحيحة".

    النص المراد مسحه:\n${text.substring(0, 15000)}`,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.INTEGER },
            type: { type: Type.STRING, enum: [QuestionType.MCQ, QuestionType.TRUE_FALSE, QuestionType.SHORT_ANSWER] },
            question: { type: Type.STRING },
            options: { 
              type: Type.ARRAY, 
              items: { type: Type.STRING }
            },
            correctAnswer: { type: Type.STRING },
            explanation: { type: Type.STRING }
          },
          required: ["id", "type", "question", "correctAnswer", "explanation"]
        }
      }
    }
  });

  try {
    return JSON.parse(response.text.trim());
  } catch (error) {
    console.error("Failed to parse quiz JSON", error);
    return [];
  }
};
