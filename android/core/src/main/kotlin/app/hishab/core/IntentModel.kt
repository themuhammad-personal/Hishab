package app.hishab.core

import kotlinx.serialization.Serializable
import java.util.Base64
import java.util.Locale
import kotlin.math.*

@Serializable private data class ModelData(val labels: List<String>, val vocab: List<String>, val idf: List<Double>, val coefScale: List<Double>, val coefQ: String, val intercept: List<Double>)
data class IntentGuess(val intent: String, val confidence: Double, val probs: List<Double>, val second: String, val smallConfidence: Double = confidence)
fun interface Classifier { fun classify(text: String): IntentGuess }

class SmallIntentModel(json: String) : Classifier {
    private val model = ledgerJson.decodeFromString<ModelData>(json)
    val labels: List<String> get() = model.labels
    private val vocab = model.vocab.withIndex().associate { it.value to it.index }
    private val coef = Base64.getDecoder().decode(model.coefQ)
    override fun classify(text: String): IntentGuess {
        val counts = mutableMapOf<Int, Int>()
        charNgrams(text).forEach { g -> vocab[g]?.let { counts[it] = (counts[it] ?: 0) + 1 } }
        val features = counts.map { (i, count) -> i to (1 + ln(count.toDouble())) * model.idf[i] }
        val norm = sqrt(features.sumOf { it.second * it.second }).takeIf { it > 0 } ?: 1.0
        val scores = model.labels.indices.map { label ->
            model.intercept[label] + features.sumOf { (idx, value) -> value / norm * coef[label * model.vocab.size + idx].toInt() * model.coefScale[label] }
        }
        return guess(scores, model.labels)
    }
    companion object {
        fun charNgrams(text: String): List<String> = text.lowercase(Locale.ROOT).split(Regex("\\s+")).filter { it.isNotEmpty() }.flatMap { word ->
            val padded = " $word "
            (3..5).flatMap { n -> (0..(padded.length - n)).map { i -> padded.substring(i, i + n) } }
        }
        fun guess(scores: List<Double>, labels: List<String>): IntentGuess {
            val max = scores.maxOrNull() ?: 0.0; val exp = scores.map { exp(it - max) }; val sum = exp.sum()
            val p = exp.map { it / sum }; val order = p.indices.sortedByDescending { p[it] }
            return IntentGuess(labels[order[0]], p[order[0]], p, labels[order[1]])
        }
        fun ensemble(small: IntentGuess, big: List<Double>, labels: List<String>): IntentGuess =
            guess(labels.indices.map { 0.8 * ln(small.probs[it] + 1e-12) + 0.2 * ln(big[it] + 1e-12) }, labels).copy(smallConfidence = small.confidence)
    }
}