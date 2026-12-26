plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}
android {
    namespace = "app.hishab"
    compileSdk = 35
    defaultConfig {
        applicationId = "app.hishab"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "3.3.1-native.1"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    // Signing: only the automatic debug key. No key or password lives in this repository.
    buildFeatures { compose = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/model-assets"))
    androidResources { noCompress += "onnx" }
}
// the model lives once in the repository (public/model, shared with the web app)
val copyModel = tasks.register<Copy>("copyModel") {
    from(rootDir.resolve("../public/model")) { include("model_int8.onnx", "vocab.json") }
    into(layout.buildDirectory.dir("generated/model-assets/model"))
}
tasks.named("preBuild") { dependsOn(copyModel) }

dependencies {
    implementation("com.caverock:androidsvg-aar:1.4")
    implementation("com.microsoft.onnxruntime:onnxruntime-android:1.20.0")
    implementation(project(":core"))
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.core:core-ktx:1.15.0")
    androidTestImplementation(platform("androidx.compose:compose-bom:2024.12.01"))
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test:runner:1.6.2")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}
