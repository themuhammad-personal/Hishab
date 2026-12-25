package app.hishab

import androidx.compose.runtime.Composable

@Composable
fun MunshiSheet(app: AppState) {
    SheetTitle(app, tb("মুনশি", "Munshi"))
    T(tb("মুনশি এখনো তৈরি হচ্ছে।", "Munshi is still being built."))
}
