import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../app/router/route_names.dart';
import '../../../../core/di/app_services.dart';
import '../../../../core/utils/nav.dart';

/// Full-bleed brand splash matching the FIXORA REV logo artwork.
class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});

  static const duration = Duration(seconds: 3);

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  static const _brandOrange = Color(0xFFE85A1A);

  @override
  void initState() {
    super.initState();
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
    Future<void>.delayed(SplashScreen.duration).then((_) {
      if (!mounted) return;
      context.goRoute(
        AppServices.auth.isLoggedIn ? RouteNames.shell : RouteNames.login,
      );
    });
  }

  @override
  void dispose() {
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.dark.copyWith(
        statusBarColor: Colors.transparent,
      ),
      child: Scaffold(
        backgroundColor: Colors.white,
        body: Stack(
          fit: StackFit.expand,
          children: [
            Image.asset(
              'assets/images/splash_art.jpg',
              fit: BoxFit.cover,
              alignment: Alignment.center,
              filterQuality: FilterQuality.high,
              semanticLabel: 'Fixora Rev – Your Garage. Our Technology.',
            ),
            // Same size / stroke as Customer splash loader.
            Align(
              alignment: const Alignment(0, 0.72),
              child: SizedBox(
                width: 36,
                height: 36,
                child: CircularProgressIndicator(
                  strokeWidth: 3.2,
                  valueColor: const AlwaysStoppedAnimation<Color>(_brandOrange),
                  backgroundColor: _brandOrange.withValues(alpha: 0.18),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
