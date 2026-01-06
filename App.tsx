
import React, { useState, useRef } from 'react';
import { BookOpen, FileUp, ListChecks, Loader2, CheckCircle2, XCircle, BrainCircuit, AlertCircle, RefreshCw, Layout, ArrowLeft, Search, Edit3, ExternalLink, ArrowRight, CheckSquare, Target, Lock } from 'lucide-react';
import { getInteractiveContent, extractExistingQuestions } from './services/geminiService';
import { QuizState, QuestionType } from './types';
import * as pdfjsLib from 'pdfjs-dist';

const PDFJS_VERSION = '5.4.530';
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${PDFJS_VERSION}/build/pdf.worker.min.mjs`;

const QUESTION_COLORS = [
  'bg-[#f8fafc] border-indigo-200', 
  'bg-[#f0fdf4] border-emerald-200', 
  'bg-[#fffbeb] border-amber-200', 
  'bg-[#fdf2f8] border-pink-200', 
  'bg-[#f5f3ff] border-violet-200',
];

const App: React.FC = () => {
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [totalPages, setTotalPages] = useState<number>(0);
  const [pageRange, setPageRange] = useState<{ start: number; end: number }>({ start: 1, end: 1 });
  const [content, setContent] = useState<string | null>(null);
  const [quiz, setQuiz] = useState<QuizState | null>(null);
  const [loading, setLoading] = useState<{ type: 'processing' | null }>({ type: null });
  const [error, setError] = useState<string | null>(null);
  const [currentStep, setCurrentStep] = useState<'upload' | 'config' | 'interactive'>('upload');

  const questionRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const linkRefs = useRef<Record<number, HTMLSpanElement | null>>({});

  const scrollToQuestion = (id: number) => {
    const el = questionRefs.current[id];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-4', 'ring-indigo-500/30');
      setTimeout(() => el.classList.remove('ring-4', 'ring-indigo-500/30'), 2000);
    }
  };

  const scrollToLink = (id: number) => {
    linkRefs.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const el = linkRefs.current[id];
    if (el) {
      el.classList.add('bg-yellow-200');
      setTimeout(() => el.classList.remove('bg-yellow-200'), 2000);
    }
  };

  const renderContentWithLinks = (text: string) => {
    const parts = text.split(/(\[سؤال-\d+\])/g);
    return parts.map((part, index) => {
      const match = part.match(/\[سؤال-(\d+)\]/);
      if (match) {
        const qId = parseInt(match[1]);
        return (
          <span 
            key={index}
            ref={el => linkRefs.current[qId] = el}
            onClick={() => scrollToQuestion(qId)}
            className="inline-flex items-center gap-1 bg-indigo-600 text-white px-3 py-1 rounded-lg text-sm font-black cursor-pointer hover:bg-indigo-700 transition-all mx-1 shadow-sm animate-pulse"
          >
            <ExternalLink size={14} />
            حل السؤال {qId} تفاعلياً
          </span>
        );
      }
      return part;
    });
  };

  const extractTextFromPDF = async (file: File, start: number, end: number) => {
    try {
      const arrayBuffer = await file.arrayBuffer();
      const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
      const pdf = await loadingTask.promise;
      let fullText = "";
      const safeStart = Math.max(1, start);
      const safeEnd = Math.min(pdf.numPages, end);
      for (let i = safeStart; i <= safeEnd; i++) {
        const page = await pdf.getPage(i);
        const textContent = await page.getTextContent();
        const strings = textContent.items.map((item: any) => item.str);
        fullText += `--- صفحة ${i} ---\n` + strings.join(" ") + "\n\n";
      }
      return fullText;
    } catch (err) {
      throw new Error("فشل استخراج المحتوى من ملف PDF.");
    }
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setPdfFile(file);
    setError(null);
    try {
      const arrayBuffer = await file.arrayBuffer();
      const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
      const pdf = await loadingTask.promise;
      setTotalPages(pdf.numPages);
      setPageRange({ start: 1, end: Math.min(pdf.numPages, 3) }); 
      setCurrentStep('config');
    } catch (err: any) {
      setError("فشل في قراءة الملف.");
    }
  };

  const processPages = async () => {
    setLoading({ type: 'processing' });
    setError(null);
    try {
      const rawText = await extractTextFromPDF(pdfFile!, pageRange.start, pageRange.end);
      const [formattedContent, questions] = await Promise.all([
        getInteractiveContent(rawText),
        extractExistingQuestions(rawText)
      ]);
      
      setContent(formattedContent);
      setQuiz({
        questions: questions.sort((a, b) => a.id - b.id),
        userAnswers: {},
        submittedQuestions: [],
        score: 0
      });
      setCurrentStep('interactive');
    } catch (err: any) {
      setError("حدث خطأ أثناء معالجة الصفحات واستخراج الأسئلة.");
    } finally {
      setLoading({ type: null });
    }
  };

  const handleAnswerChange = (questionId: number, answer: string) => {
    if (!quiz || quiz.submittedQuestions.includes(questionId)) return;
    setQuiz(prev => prev ? ({
      ...prev,
      userAnswers: { ...prev.userAnswers, [questionId]: answer }
    }) : null);
  };

  const handleCorrectIndividualQuestion = (questionId: number) => {
    if (!quiz || quiz.submittedQuestions.includes(questionId)) return;
    
    setQuiz(prev => {
      if (!prev) return null;
      const q = prev.questions.find(item => item.id === questionId);
      let newScore = prev.score;
      if (q) {
        const isCorrect = q.type === QuestionType.SHORT_ANSWER 
          ? (prev.userAnswers[questionId]?.trim().length > 5)
          : (prev.userAnswers[questionId] === q.correctAnswer);
        if (isCorrect) newScore++;
      }
      return {
        ...prev,
        submittedQuestions: [...prev.submittedQuestions, questionId],
        score: newScore
      };
    });

    setTimeout(() => {
      const currentIndex = quiz.questions.findIndex(q => q.id === questionId);
      if (currentIndex < quiz.questions.length - 1) {
        const nextQ = quiz.questions[currentIndex + 1];
        scrollToQuestion(nextQ.id);
      }
    }, 1000);
  };

  const reset = () => {
    setPdfFile(null);
    setQuiz(null);
    setContent(null);
    setCurrentStep('upload');
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] text-[#1e293b] font-['Cairo'] pb-20 selection:bg-indigo-100">
      <nav className="bg-white border-b-4 border-indigo-600 shadow-sm sticky top-0 z-50 py-4 px-8">
        <div className="max-w-7xl mx-auto flex justify-between items-center gap-6">
          <div className="flex items-center gap-5">
            <div className="bg-indigo-600 p-2.5 rounded-2xl text-white shadow-lg transform hover:rotate-6 transition-transform hidden sm:block">
              <BrainCircuit size={32} />
            </div>
            <div>
              <h1 className="text-2xl font-black text-indigo-900 leading-none">الوكيل التعليمي الفوري</h1>
              <p className="text-[10px] font-bold text-slate-400 mt-1 uppercase tracking-widest">مستشارك الذكي للتفوق</p>
            </div>
          </div>

          {currentStep === 'interactive' && quiz && (
            <div className="flex items-center gap-3 sm:gap-6 flex-1 justify-center max-w-xl">
              <div className="flex items-center gap-3 bg-indigo-50 px-5 py-2 rounded-2xl border-2 border-indigo-100 shadow-sm">
                <Target size={24} className="text-indigo-600 hidden xs:block" />
                <div className="text-right">
                   <div className="text-xs font-black text-indigo-400 uppercase tracking-tighter">النقاط</div>
                   <div className="text-xl font-black text-indigo-900 leading-none">{quiz.score} <small className="text-[10px] opacity-40">من {quiz.questions.length}</small></div>
                </div>
              </div>
              <div className="flex items-center gap-3 bg-emerald-50 px-5 py-2 rounded-2xl border-2 border-emerald-100 shadow-sm">
                <CheckSquare size={24} className="text-emerald-600 hidden xs:block" />
                <div className="text-right">
                   <div className="text-xs font-black text-emerald-400 uppercase tracking-tighter">أنجزت</div>
                   <div className="text-xl font-black text-emerald-900 leading-none">{quiz.submittedQuestions.length} <small className="text-[10px] opacity-40">من {quiz.questions.length}</small></div>
                </div>
              </div>
            </div>
          )}

          {currentStep !== 'upload' && (
            <button onClick={reset} className="flex items-center gap-2 bg-slate-100 hover:bg-red-50 hover:text-red-600 px-5 py-2.5 rounded-2xl font-black transition-all text-slate-600 shadow-sm">
              <RefreshCw size={20} /> <span className="hidden sm:inline">إنهاء</span>
            </button>
          )}
        </div>
      </nav>

      <main className="max-w-6xl mx-auto px-4 mt-12">
        {error && (
          <div className="bg-red-50 border-r-8 border-red-600 p-8 rounded-[2.5rem] mb-12 flex items-center gap-6 animate-shake shadow-2xl text-right">
            <AlertCircle size={44} className="text-red-600 shrink-0" />
            <p className="text-2xl font-black text-red-900 leading-snug">{error}</p>
          </div>
        )}

        {currentStep === 'upload' && (
          <div className="bg-white p-20 rounded-[5rem] shadow-2xl border-4 border-dashed border-indigo-100 text-center flex flex-col items-center gap-12 mt-16 animate-in fade-in zoom-in duration-500">
            <div className="bg-indigo-50 p-16 rounded-[4rem] text-indigo-600 shadow-inner group transition-all hover:bg-indigo-100">
              <FileUp size={120} strokeWidth={1} className="group-hover:scale-110 transition-transform" />
            </div>
            <div>
              <h2 className="text-6xl font-black text-slate-800 mb-8 tracking-tighter">رحلتك نحو التميز تبدأ هنا</h2>
              <p className="text-3xl text-slate-500 font-bold max-w-3xl leading-relaxed">
                ارفع ملفك الآن لنحول الدراسة إلى تجربة تفاعلية شيقة تجعلك مستعداً دائماً للتفوق.
              </p>
            </div>
            <label className="bg-indigo-600 hover:bg-indigo-700 text-white px-20 py-8 rounded-[3rem] font-black text-4xl cursor-pointer transition-all shadow-2xl hover:scale-105 active:scale-95 flex items-center gap-6 border-b-[12px] border-indigo-900">
              <FileUp size={48} />
              ابدأ المذاكرة الذكية
              <input type="file" accept=".pdf" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>
        )}

        {currentStep === 'config' && (
          <div className="bg-white p-16 rounded-[5rem] shadow-2xl animate-in slide-in-from-bottom-12 duration-500 border-t-8 border-indigo-50">
            <div className="flex items-center justify-end gap-6 mb-12 border-b-4 border-slate-50 pb-8">
              <div className="text-right">
                <h2 className="text-5xl font-black text-slate-800">تخصيص مسار النجاح</h2>
                <p className="text-xl font-bold text-slate-400 mt-2">اختر الصفحات التي تريد إتقانها اليوم</p>
              </div>
              <div className="bg-indigo-100 p-5 rounded-[2rem] text-indigo-600 shadow-sm"><Layout size={48} /></div>
            </div>
            <div className="grid lg:grid-cols-2 gap-16">
              <div className="space-y-10">
                <div className="p-10 bg-slate-50 rounded-[3rem] border-2 border-slate-100 shadow-inner text-right">
                  <span className="text-slate-400 font-black text-sm uppercase mb-4 block tracking-widest">الكتاب المختار:</span>
                  <div className="flex items-center justify-end gap-5 text-indigo-900 font-black text-3xl truncate">
                    {pdfFile?.name}
                    <div className="p-4 bg-white rounded-3xl text-indigo-600 shadow-sm"><FileUp size={32} /></div>
                  </div>
                </div>
                <div className="p-10 bg-indigo-50 rounded-[3rem] border-4 border-white shadow-2xl text-right">
                  <div className="flex justify-between items-center mb-8 text-indigo-900 font-black text-2xl">
                    <span className="bg-indigo-600 text-white px-6 py-2 rounded-full text-lg shadow-xl">{totalPages} صفحة</span>
                    <span>نطاق التركيز:</span>
                  </div>
                  <div className="flex items-center gap-8">
                    <div className="flex-1">
                      <label className="text-sm font-black text-indigo-400 mb-3 block">إلى صفحة</label>
                      <input type="number" value={pageRange.end} min={pageRange.start} max={totalPages} onChange={e => setPageRange(p => ({...p, end: Math.min(totalPages, Number(e.target.value))}))} className="w-full p-6 rounded-[2rem] border-4 border-white focus:border-indigo-400 outline-none text-4xl font-black text-center shadow-md transition-all" />
                    </div>
                    <div className="flex-1">
                      <label className="text-sm font-black text-indigo-400 mb-3 block">من صفحة</label>
                      <input type="number" value={pageRange.start} min="1" max={pageRange.end} onChange={e => setPageRange(p => ({...p, start: Math.max(1, Number(e.target.value))}))} className="w-full p-6 rounded-[2rem] border-4 border-white focus:border-indigo-400 outline-none text-4xl font-black text-center shadow-md transition-all" />
                    </div>
                  </div>
                </div>
              </div>
              <div className="bg-slate-900 text-white p-12 rounded-[4rem] flex flex-col justify-center items-center text-center shadow-2xl border-b-[16px] border-slate-950">
                <Target size={100} className="text-amber-400 mb-10 animate-pulse" />
                <h3 className="text-4xl font-black mb-6">هل أنت مستعد للتحدي؟</h3>
                <p className="text-slate-300 text-2xl font-bold mb-12 leading-relaxed">
                  سنحول هذه الصفحات إلى رحلة تفاعلية ذكية تضمن لك الفهم العميق والتركيز العالي.
                </p>
                <button onClick={processPages} className="w-full bg-emerald-500 hover:bg-emerald-600 text-white py-8 rounded-[2.5rem] font-black text-3xl shadow-xl transition-all flex items-center justify-center gap-6 border-b-8 border-emerald-800">
                  انطلق نحو النجاح
                  <ArrowLeft size={40} />
                </button>
              </div>
            </div>
          </div>
        )}

        {currentStep === 'interactive' && quiz && (
          <div className="space-y-16 animate-in fade-in duration-700">
            <div className="bg-white p-12 md:p-16 rounded-[4rem] shadow-2xl border-t-[20px] border-indigo-600 relative overflow-hidden">
              <div className="absolute top-12 right-12 text-indigo-50/20 pointer-events-none">
                <BookOpen size={180} />
              </div>
              <div className="relative z-10 text-right">
                <div className="flex items-center justify-end gap-6 mb-12 border-b-4 border-slate-50 pb-8">
                  <h2 className="text-4xl font-black text-indigo-900">المادة العلمية التفاعلية</h2>
                  <div className="bg-indigo-600 p-3 rounded-2xl text-white shadow-xl"><BookOpen size={32} /></div>
                </div>
                <div className="prose prose-indigo max-w-none text-slate-700 leading-[2.4] text-[24px] font-bold whitespace-pre-wrap text-justify">
                  {content ? renderContentWithLinks(content) : null}
                </div>
              </div>
            </div>

            <div className="space-y-10">
              <div className="flex items-center justify-end gap-6 px-12">
                <h2 className="text-4xl font-black text-slate-800">تحديات الفهم والتركيز</h2>
                <div className="bg-emerald-600 p-3 rounded-2xl text-white shadow-2xl transform -rotate-2"><ListChecks size={32} /></div>
              </div>
              
              <div className="grid gap-8">
                {quiz.questions.map((q, idx) => {
                  const isSubmitted = quiz.submittedQuestions.includes(q.id);
                  const isCorrect = q.type !== QuestionType.SHORT_ANSWER && quiz.userAnswers[q.id] === q.correctAnswer;
                  const colorStyle = QUESTION_COLORS[idx % QUESTION_COLORS.length];
                  const isShortAnswer = q.type === QuestionType.SHORT_ANSWER;
                  const isVisible = idx === 0 || quiz.submittedQuestions.includes(quiz.questions[idx - 1].id);

                  return (
                    <div 
                      key={q.id} 
                      ref={el => questionRefs.current[q.id] = el}
                      className={`p-10 md:p-12 rounded-[3.5rem] border-4 transition-all duration-700 shadow-xl relative overflow-hidden max-w-4xl mx-auto w-full ${
                        !isVisible ? 'opacity-40 grayscale pointer-events-none scale-95 blur-[2px]' : 'animate-in slide-in-from-bottom-12'
                      } ${
                        isSubmitted 
                          ? (isShortAnswer ? 'bg-indigo-50 border-indigo-300' : (isCorrect ? 'bg-emerald-50 border-emerald-400' : 'bg-red-50 border-red-400'))
                          : `${colorStyle}`
                      }`}
                    >
                      <div className="flex justify-between items-start mb-8">
                        <div className="flex flex-col gap-2 text-right items-end">
                          <span className={`px-8 py-2 rounded-full text-[12px] font-black uppercase tracking-widest shadow-sm ${
                            isSubmitted ? 'bg-indigo-600 text-white' : 'bg-slate-900 text-white'
                          }`}>تحدي رقم {q.id}</span>
                          <button 
                            onClick={() => scrollToLink(q.id)}
                            className="flex items-center gap-1 text-indigo-600 font-black text-sm hover:underline mt-1"
                          >
                            رجوع لموقع المعلومة <ArrowRight size={16} />
                          </button>
                        </div>
                        {isSubmitted && !isShortAnswer && (
                          <div className={`text-3xl font-black flex items-center gap-3 ${isCorrect ? 'text-emerald-700' : 'text-red-700'}`}>
                            {isCorrect ? 'أحسنت!' : 'حاول ثانية'}
                            {isCorrect ? <CheckCircle2 size={40} strokeWidth={3} /> : <XCircle size={40} strokeWidth={3} />}
                          </div>
                        )}
                        {!isVisible && (
                           <div className="bg-slate-800 text-white px-5 py-2 rounded-2xl font-black flex items-center gap-2">
                             <Lock size={16} /> أتقن ما قبله لتفتح هذا التحدي
                           </div>
                        )}
                      </div>

                      <p className="text-[26px] font-black text-slate-900 mb-10 leading-snug text-right">
                        {q.question}
                      </p>

                      {isShortAnswer ? (
                        <textarea
                          disabled={isSubmitted || !isVisible}
                          value={quiz.userAnswers[q.id] || ''}
                          onChange={(e) => handleAnswerChange(q.id, e.target.value)}
                          placeholder="عبر عن فهمك هنا..."
                          className={`w-full p-8 rounded-[2rem] border-3 border-slate-200 focus:border-indigo-500 outline-none text-[20px] font-black min-h-[180px] transition-all bg-white/60 text-right shadow-inner`}
                        />
                      ) : (
                        <div className="grid md:grid-cols-2 gap-5">
                          {(q.options && q.options.length > 0 ? q.options : ['صواب', 'خطأ']).map((opt, oIdx) => {
                            const isSelected = quiz.userAnswers[q.id] === opt;
                            const isTheRightOne = isSubmitted && opt === q.correctAnswer;
                            const isTheWrongOne = isSubmitted && isSelected && !isCorrect;

                            return (
                              <button
                                key={oIdx}
                                onClick={() => handleAnswerChange(q.id, opt)}
                                disabled={isSubmitted || !isVisible}
                                className={`p-6 text-right border-3 rounded-[2rem] font-black text-xl transition-all flex items-center gap-6 relative overflow-hidden group ${
                                  isSelected 
                                    ? 'bg-indigo-600 border-indigo-700 text-white shadow-lg' 
                                    : 'bg-white/90 border-transparent text-slate-700 hover:border-indigo-300 shadow-sm'
                                } ${isTheRightOne ? 'bg-emerald-500 border-emerald-600 text-white ring-8 ring-emerald-100' : ''} ${isTheWrongOne ? 'bg-red-500 border-red-600 text-white' : ''}`}
                              >
                                <div className={`w-8 h-8 rounded-full border-3 shrink-0 flex items-center justify-center transition-all ${isSelected ? 'border-white bg-white' : 'border-slate-200 bg-white'}`}>
                                  {isSelected && <div className="w-3 h-3 bg-indigo-600 rounded-full" />}
                                </div>
                                <span className="flex-1 leading-snug">{opt}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {!isSubmitted && isVisible && (
                        <div className="mt-8 text-center">
                          <button 
                            onClick={() => handleCorrectIndividualQuestion(q.id)}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white px-10 py-4 rounded-[2rem] text-2xl font-black shadow-lg transition-all hover:scale-105 active:scale-95 flex items-center gap-3 mx-auto border-b-4 border-emerald-800"
                          >
                            <CheckSquare size={24} />
                            تأكد من إجابتك واستمر
                          </button>
                        </div>
                      )}

                      {isSubmitted && (
                        <div className={`mt-10 p-8 rounded-[2.5rem] border-r-[12px] shadow-lg animate-in slide-in-from-top-6 ${
                          isShortAnswer ? 'bg-indigo-100/40 border-indigo-600' : (isCorrect ? 'bg-emerald-100/40 border-emerald-600' : 'bg-orange-100/40 border-orange-500')
                        }`}>
                          <div className="flex gap-6 items-start flex-row-reverse">
                            <div className={`p-4 rounded-[1.2rem] text-white shadow-lg shrink-0 ${isShortAnswer ? 'bg-indigo-600' : (isCorrect ? 'bg-emerald-600' : 'bg-orange-500')}`}>
                              <BrainCircuit size={36} />
                            </div>
                            <div className="space-y-3 flex-1 text-right">
                              <h4 className="text-xl font-black text-slate-900 border-b-2 border-white pb-1 inline-block">تعليق المرشد الذكي:</h4>
                              <div className="bg-white/50 p-5 rounded-[1.5rem] border border-white shadow-sm mt-2">
                                <span className="text-slate-400 text-[10px] font-black block mb-1 uppercase tracking-widest text-right">المعلومة الدقيقة:</span>
                                <p className="text-[#1e293b] text-xl font-black leading-tight">{q.correctAnswer}</p>
                              </div>
                              <p className="text-[#334155] text-lg font-bold leading-relaxed italic pr-4 border-r-3 border-indigo-200">{q.explanation}</p>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              
              {quiz.submittedQuestions.length === quiz.questions.length && (
                 <div className="bg-gradient-to-r from-emerald-600 to-indigo-600 p-16 rounded-[4rem] text-white text-center shadow-2xl border-b-[12px] border-indigo-950 max-w-4xl mx-auto">
                    <CheckCircle2 size={80} className="mx-auto mb-6 text-white" />
                    <h2 className="text-5xl font-black mb-6 tracking-tight">أنت بطل اليوم!</h2>
                    <p className="text-2xl font-bold max-w-xl mx-auto leading-relaxed">
                       لقد أكملت المهمة بنجاح وأثبت جدارتك. مجموع نقاطك {quiz.score} هو دليل على تركيزك واجتهادك.
                    </p>
                    <button onClick={reset} className="mt-10 bg-white text-indigo-900 px-12 py-5 rounded-[2rem] font-black text-2xl shadow-xl hover:scale-105 transition-all">
                       تحدي جديد
                    </button>
                 </div>
              )}
            </div>
          </div>
        )}
      </main>

      {loading.type && (
        <div className="fixed inset-0 bg-[#020617]/98 backdrop-blur-3xl z-[1000] flex flex-col items-center justify-center p-16 text-center text-white">
          <div className="relative mb-20">
            <Loader2 className="animate-spin text-indigo-500" size={200} strokeWidth={0.5} />
            <div className="absolute inset-0 flex items-center justify-center">
              <BrainCircuit className="text-white animate-pulse" size={80} />
            </div>
          </div>
          <h2 className="text-7xl font-black mb-8 tracking-tighter text-transparent bg-clip-text bg-gradient-to-b from-white to-indigo-400 text-right">نـصـنـع طـريـق نـجـاحـك...</h2>
          <p className="text-3xl text-indigo-100/70 font-bold max-w-3xl leading-tight">يتم الآن تحويل مادتك العلمية إلى تجربة تفاعلية ذكية لتصبح الدراسة أسهل وأمتع من أي وقت مضى.</p>
        </div>
      )}
    </div>
  );
};

export default App;
