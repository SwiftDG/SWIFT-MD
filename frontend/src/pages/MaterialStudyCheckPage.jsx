import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import MathText from "../components/MathText";
import { supabase } from "../lib/supabase";
import { track } from "../lib/analytics";

const ROUND_SIZE = 10;

export default function MaterialStudyCheckPage() {
  const { materialId } = useParams();
  const navigate = useNavigate();
  const [material, setMaterial] = useState(null);
  const [questionType, setQuestionType] = useState("mcq");
  const [focus, setFocus] = useState("");
  const [started, setStarted] = useState(false);
  const [questions, setQuestions] = useState([]);
  const [round, setRound] = useState(0);
  const [startPart, setStartPart] = useState(0);
  const [section, setSection] = useState("");
  const [provider, setProvider] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [current, setCurrent] = useState(0);
  const [answer, setAnswer] = useState("");
  const [checked, setChecked] = useState(false);
  const [score, setScore] = useState({ answered: 0, correct: 0 });

  useEffect(() => {
    async function loadMaterial() {
      const { data, error: materialError } = await supabase
        .from("materials")
        .select("id, title, course_code")
        .eq("id", materialId)
        .single();
      if (materialError || !data) setError("This material could not be found.");
      else setMaterial(data);
    }
    loadMaterial();
  }, [materialId]);

  async function fetchRound(nextRound, seen) {
    setLoading(true);
    setError("");
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) throw new Error("Please sign in again to practise.");

      const response = await fetch(`${import.meta.env.VITE_BACKEND_URL}/ai/material-study-check`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({
          material_id: Number(materialId),
          question_type: questionType,
          num_questions: ROUND_SIZE,
          focus: focus.trim() || null,
          round: nextRound,
          exclude: seen.slice(-400),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || "Practice could not start. Try again.");
      if (!data.questions?.length) throw new Error("No new questions came back for this part. Try Keep going again.");
      return data;
    } finally {
      setLoading(false);
    }
  }

  async function start(event) {
    event.preventDefault();
    try {
      // Start somewhere different each session so returning students don't
      // keep getting the opening pages; rounds then continue in order.
      const start = Math.floor(Math.random() * 400);
      const data = await fetchRound(start, []);
      setQuestions(data.questions);
      setStartPart(start);
      setRound(0);
      setSection(data.section || "");
      setProvider(data.provider || "");
      setCurrent(0);
      setAnswer("");
      setChecked(false);
      setScore({ answered: 0, correct: 0 });
      setStarted(true);
      track("practice_start", { material_id: Number(materialId), question_type: questionType, focus: !!focus.trim() });
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function keepGoing() {
    try {
      const nextRound = round + 1;
      const data = await fetchRound(startPart + nextRound, questions.map((q) => q.question));
      const firstNew = questions.length;
      setQuestions((previous) => [...previous, ...data.questions]);
      setRound(nextRound);
      setSection(data.section || "");
      moveToQuestion(firstNew);
      track("practice_more", { material_id: Number(materialId), round: nextRound });
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  function moveToQuestion(index) {
    setCurrent(index);
    setAnswer("");
    setChecked(false);
  }

  const question = questions[current];
  const acceptedAnswers = question
    ? [question.correct_answer, ...(question.acceptable_answers || [])]
        .filter(Boolean)
        .map((value) => String(value).trim().toLowerCase())
    : [];
  const isCorrect = checked && acceptedAnswers.includes(answer.trim().toLowerCase());
  const atEnd = current === questions.length - 1;
  const percent = score.answered ? Math.round((score.correct / score.answered) * 100) : 0;

  function check() {
    const right = acceptedAnswers.includes(answer.trim().toLowerCase());
    setChecked(true);
    setScore((s) => ({ answered: s.answered + 1, correct: s.correct + (right ? 1 : 0) }));
    track("practice_answer", { material_id: Number(materialId), correct: right });
  }

  return (
    <div className="study-check-page">
      <header className="study-check-header">
        <button type="button" className="swift-brand" onClick={() => navigate("/home")}>
          <span className="swift-brand-mark">S</span><span>Swift</span>
        </button>
        <button type="button" className="viewer-back-button" onClick={() => navigate(-1)}>
          <span aria-hidden="true">←</span> Material
        </button>
      </header>

      <main className="study-check-main">
        <section className="study-check-intro">
          <h1>Practise this material</h1>
          <p className="study-check-source">
            <strong>{material?.course_code || "Course material"}</strong>
            <span>{material?.title || "Loading material…"}</span>
          </p>
          {!started && (
            <p>Questions come in rounds of {ROUND_SIZE} and move through the whole material. Keep going as long as you like; you won&rsquo;t see the same question twice.</p>
          )}
        </section>

        {!started && (
          <form className="study-check-form" onSubmit={start}>
            <fieldset>
              <legend>Question type</legend>
              <div className="study-check-choice-row">
                <button type="button" className={questionType === "mcq" ? "is-selected" : ""} onClick={() => setQuestionType("mcq")}>Multiple choice</button>
                <button type="button" className={questionType === "german" ? "is-selected" : ""} onClick={() => setQuestionType("german")}>Fill in the blank</button>
              </div>
            </fieldset>
            <label htmlFor="study-focus">Focus <span>Optional</span></label>
            <input id="study-focus" value={focus} onChange={(event) => setFocus(event.target.value)} placeholder="For example: Bernoulli equation" maxLength={120} />
            <small>Use a topic or term that appears in the material.</small>
            {error && <p className="study-check-error">{error}</p>}
            <button type="submit" className="swift-primary-button study-check-generate" disabled={loading || !material}>
              {loading ? "Reading the material…" : "Start practice"}
            </button>
          </form>
        )}

        {started && question && (
          <section className="study-check-session" aria-live="polite">
            <div className="study-check-proof">
              <span>{section ? `Round ${round + 1} · ${section}` : `Round ${round + 1}`}</span>
              <span>{score.answered ? `${score.correct}/${score.answered} correct (${percent}%)` : provider}</span>
            </div>
            <p className="study-check-progress">Question {current + 1} of {questions.length}</p>
            <h2><MathText text={question.question} /></h2>
            {questionType === "mcq" ? (
              <div className="study-check-options">
                {Object.entries(question.options || {}).map(([key, value]) => (
                  <button type="button" key={key} disabled={checked} className={answer === key ? "is-selected" : ""} onClick={() => setAnswer(key)}>
                    <strong>{key}</strong><MathText text={value} />
                  </button>
                ))}
              </div>
            ) : (
              <input className="study-check-answer" value={answer} disabled={checked} onChange={(event) => setAnswer(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && answer.trim() && !checked) check(); }} placeholder="Type your answer" />
            )}
            {!checked ? (
              <button type="button" className="swift-primary-button" disabled={!answer.trim()} onClick={check}>Check answer</button>
            ) : (
              <div className={isCorrect ? "study-check-feedback is-correct" : "study-check-feedback"}>
                <strong>{isCorrect ? "Correct." : <>Answer: <MathText text={String(question.correct_answer ?? "")} /></>}</strong>
                {question.explanation && <p><MathText text={question.explanation} /></p>}
              </div>
            )}
            {error && <p className="study-check-error">{error}</p>}
            <div className="study-check-footer">
              <button type="button" disabled={current === 0} onClick={() => moveToQuestion(current - 1)}>Previous</button>
              {!atEnd ? (
                <button type="button" onClick={() => moveToQuestion(current + 1)}>Next question →</button>
              ) : (
                <button type="button" onClick={keepGoing} disabled={loading}>
                  {loading ? "Loading the next part…" : `Keep going: ${ROUND_SIZE} more →`}
                </button>
              )}
            </div>
            {atEnd && (
              <button type="button" className="study-check-reset" onClick={() => { setStarted(false); setQuestions([]); setError(""); }}>
                Change question type or focus
              </button>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
