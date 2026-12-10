import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../app/theme/app_colors.dart';

/// Local profile picture helpers for the mechanic Profile tab.
class ProfilePhoto {
  ProfilePhoto._();

  static String _key(String employeeId) =>
      'mechanic.profile.photo.${employeeId.isEmpty ? 'default' : employeeId}';

  static Future<Uint8List?> load(String employeeId) async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_key(employeeId));
    if (raw == null || raw.isEmpty) return null;
    try {
      return base64Decode(raw);
    } catch (_) {
      return null;
    }
  }

  static Future<void> save(String employeeId, Uint8List bytes) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_key(employeeId), base64Encode(bytes));
  }

  static Future<void> clear(String employeeId) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_key(employeeId));
  }

  /// Gallery or camera → compressed image bytes.
  static Future<Uint8List?> pick({required bool camera}) async {
    try {
      final file = await ImagePicker().pickImage(
        source: camera ? ImageSource.camera : ImageSource.gallery,
        maxWidth: 1200,
        imageQuality: 85,
      );
      if (file == null) return null;
      return file.readAsBytes();
    } catch (_) {
      return null;
    }
  }

  /// Bottom sheet: Gallery / Camera / Remove.
  static Future<Uint8List?> choose(
    BuildContext context, {
    bool hasPhoto = false,
  }) async {
    final choice = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (ctx) => Container(
        margin: const EdgeInsets.all(12),
        padding: const EdgeInsets.fromLTRB(8, 10, 8, 8),
        decoration: BoxDecoration(
          color: AppColors.surface,
          borderRadius: BorderRadius.circular(22),
        ),
        child: SafeArea(
          top: false,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: Text(
                    'Profile picture',
                    style: TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w800,
                      color: AppColors.ink,
                    ),
                  ),
                ),
              ),
              ListTile(
                leading: Icon(Icons.photo_library_outlined, color: AppColors.primary),
                title: Text('Choose from gallery',
                    style: TextStyle(fontWeight: FontWeight.w600, color: AppColors.ink)),
                onTap: () => Navigator.of(ctx).pop('gallery'),
              ),
              ListTile(
                leading: Icon(Icons.photo_camera_outlined, color: AppColors.primary),
                title: Text('Take a photo',
                    style: TextStyle(fontWeight: FontWeight.w600, color: AppColors.ink)),
                onTap: () => Navigator.of(ctx).pop('camera'),
              ),
              if (hasPhoto)
                ListTile(
                  leading: Icon(Icons.delete_outline_rounded, color: AppColors.danger),
                  title: Text('Remove photo',
                      style: TextStyle(fontWeight: FontWeight.w600, color: AppColors.danger)),
                  onTap: () => Navigator.of(ctx).pop('remove'),
                ),
            ],
          ),
        ),
      ),
    );

    if (choice == null) return null;
    if (choice == 'remove') return Uint8List(0); // empty = remove
    return pick(camera: choice == 'camera');
  }
}
