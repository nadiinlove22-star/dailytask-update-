plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    buildFeatures {
        buildConfig = true
    }

    namespace = "com.dailytask.app"
    compileSdk = 35

    defaultConfig {
        // Keep this applicationId permanently. Future APKs must use the same ID
        // and the same release keystore to install as in-place updates.
        applicationId = "com.dailytask.app.final"
        minSdk = 23
        targetSdk = 35
        versionCode = 11
        versionName = "2.0.3"
    }

    signingConfigs {
        create("release") {
            val storePath = System.getenv("ANDROID_KEYSTORE_PATH")
                ?: throw GradleException("ANDROID_KEYSTORE_PATH is required for a signed release")
            storeFile = file(storePath)
            storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                ?: throw GradleException("ANDROID_KEYSTORE_PASSWORD is required")
            keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                ?: throw GradleException("ANDROID_KEY_ALIAS is required")
            keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
                ?: throw GradleException("ANDROID_KEY_PASSWORD is required")
        }
    }

    buildTypes {
        getByName("release") {
            signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.webkit:webkit:1.12.1")
}
